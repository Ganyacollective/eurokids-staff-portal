// A dictated note, cleaned up before it is saved.
//
// The dictation happens on the device — Wispr Flow, the Mac's dictation key,
// the tablet keyboard's mic — and arrives here as text. Claude fixes what
// was misheard (place names especially), writes the coordinator's Hindi in
// English, and keeps every fact and impression as it was said. Nothing is
// saved by this route: the hub shows the cleaned version in the note box,
// and the person decides whether to keep it.

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { claudeReady } from "@/lib/claude";
import { tidyNote } from "@/lib/enquiry-insight";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.toLowerCase().startsWith("bearer ")) return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });
  if (!claudeReady()) return NextResponse.json({ ok: false, error: "ANTHROPIC_API_KEY is not set on this deployment." }, { status: 400 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const asUser = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { global: { headers: { Authorization: auth } } });
  const { data: who } = await asUser.auth.getUser();
  if (!who?.user) return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });

  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const [{ data: mods }, { data: prof }] = await Promise.all([
    admin.from("module_access").select("module").eq("user_id", who.user.id).in("module", ["admission", "finance"]),
    admin.from("profiles").select("role").eq("id", who.user.id).maybeSingle(),
  ]);
  if (!((mods && mods.length) || prof?.role === "admin")) {
    return NextResponse.json({ ok: false, error: "You need Admission or Finance." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const text = String(body.text || "").trim();
  if (!text) return NextResponse.json({ ok: false, error: "There is nothing to tidy." }, { status: 400 });
  if (text.length > 8000) return NextResponse.json({ ok: false, error: "That note is too long to tidy in one go." }, { status: 400 });

  try {
    return NextResponse.json({ ok: true, text: await tidyNote(admin, text, who.user.id) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 502 });
  }
}
