// Claude's reading of one family: the one-line story, the chance they join,
// the reasons, and the next step. See lib/enquiry-insight for what it is
// told and why.
//
// The hub calls this by itself — when a card opens on a family whose record
// has moved since the last reading, and after a note is added — so the
// button that used to say "Summarise this family" is gone. If nothing has
// happened since the last reading, the stored one is returned and Claude is
// not asked again. `force: true` asks regardless.
//
// It used to write ai_summary onto the enquiry row, which fired the row's
// touch trigger and made the card say "last worked just now" about a family
// nobody had touched. It now writes to enquiry_insight and leaves the
// enquiry alone.

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { claudeReady } from "@/lib/claude";
import { refreshInsight } from "@/lib/enquiry-insight";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.toLowerCase().startsWith("bearer ")) {
    return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });
  }
  if (!claudeReady()) {
    return NextResponse.json({ ok: false, error: "ANTHROPIC_API_KEY is not set on this deployment." }, { status: 400 });
  }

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
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ ok: false, error: "Which enquiry?" }, { status: 400 });

  try {
    const r = await refreshInsight(admin, id, { force: body.force === true, actor: who.user.id });
    // `summary` kept at the top level for anything still reading the old shape.
    return NextResponse.json({ ok: true, fresh: r.fresh, summary: r.insight.summary, insight: r.insight });
  } catch (err) {
    const msg = (err as Error).message;
    return NextResponse.json({ ok: false, error: msg }, { status: msg === "No such enquiry." ? 404 : 502 });
  }
}
