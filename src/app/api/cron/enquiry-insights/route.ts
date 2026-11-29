// Each morning, before anyone opens the hub: every open enquiry whose record
// has moved since Claude last read it gets read again, so the list's
// "chance" column and the morning's cards are current without anybody
// waiting on them.
//
// Bounded — at most MAX families a run, four at a time — so a backlog can
// never turn one morning into a large bill. Whatever is left is picked up
// the next morning, or the moment somebody opens that card.

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { claudeReady } from "@/lib/claude";
import { refreshInsight } from "@/lib/enquiry-insight";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX = 80;
const CRON_SECRET = process.env.CRON_SECRET;

export async function GET(req: NextRequest) {
  const provided = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!CRON_SECRET || provided !== CRON_SECRET) {
    return NextResponse.json({ ok: false, error: "Unauthorised" }, { status: 401 });
  }
  if (!claudeReady()) return NextResponse.json({ ok: true, skipped: "no ANTHROPIC_API_KEY" });

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } });

  // Open families in this year or next, newest activity first.
  const now = new Date(), sy = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
  const ay = (a: number) => `${String(a).slice(2)}-${String(a + 1).slice(2)}`;
  const { data: rows, error } = await admin.schema("eurokids").from("v_enquiry")
    .select("id, activity_at, ai_basis_at, ai_chance")
    .in("academic_year", [ay(sy), ay(sy + 1)]).eq("closed", false)
    .order("activity_at", { ascending: false }).limit(1000);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const due = (rows || []).filter(r => r.ai_chance == null || !r.ai_basis_at
    || new Date(r.ai_basis_at) < new Date(r.activity_at)).slice(0, MAX);

  let done = 0, failed = 0;
  const queue = [...due];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      try { await refreshInsight(admin, r.id); done++; } catch { failed++; }
    }
  }));
  return NextResponse.json({ ok: true, considered: rows?.length || 0, due: due.length, done, failed });
}
