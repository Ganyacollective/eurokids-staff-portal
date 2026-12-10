// Everything noted for the HR manager since the last send, in one email.
//
// Notes are typed in the staff portal while doing something else — approving
// a leave that came in late, reading a report — and pile up unsent. This
// sends them, grouped by person, from hr@ to the manager's address (set once
// in the portal), and marks them sent so the next email only carries new ones.

import { NextRequest, NextResponse } from "next/server";
import { hrGate } from "@/lib/staff-auth";
import { renderEmail, esc, HR_EMAIL } from "@/lib/brand-email";
import { sendMail, mailReady } from "@/lib/mailer";

export async function POST(req: NextRequest) {
  const g = await hrGate(req);
  if (!g) return NextResponse.json({ ok: false, error: "Only HR or an admin can send this." }, { status: 403 });
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty body is fine */ }

  const { data: setting } = await g.admin.from("hr_settings").select("value").eq("key", "manager_email").maybeSingle();
  // One address or several, separated by commas — the manager, and anyone
  // else who follows up (Sunita).
  const list = String(setting?.value || "").split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
  const bad = list.filter(x => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  if (!list.length || bad.length) {
    return NextResponse.json({ ok: false, error: bad.length ? `Not an email address: ${bad.join(", ")}` : "Set who the notes go to first." }, { status: 400 });
  }
  const to = list.join(", ");

  const { data: notes, error } = await g.admin.from("hr_note")
    .select("id, employee_id, employee_name, body, leave_request_id, created_at")
    .is("sent_at", null).order("created_at", { ascending: true }).limit(500);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!notes?.length) return NextResponse.json({ ok: false, error: "There are no new notes to send." }, { status: 400 });

  // Leave context, so "talk to her about this" says which leave.
  const lids = [...new Set(notes.map(n => n.leave_request_id).filter(Boolean))] as string[];
  const { data: leaves } = lids.length
    ? await g.admin.from("leave_requests").select("id, leave_type, start_date, end_date, total_days, applied_at").in("id", lids)
    : { data: [] as { id: string; leave_type: string; start_date: string; end_date: string; total_days: number; applied_at: string }[] };
  const lv = new Map((leaves || []).map(l => [l.id, l]));
  const d = (s: string) => new Date(s.length === 10 ? s + "T00:00:00Z" : s)
    .toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" });

  const groups = new Map<string, typeof notes>();
  for (const n of notes) {
    const k = n.employee_name || "General";
    groups.set(k, [...(groups.get(k) || []), n]);
  }
  const people = [...groups.keys()].sort((a, z) => (a === "General" ? 1 : z === "General" ? -1 : a.localeCompare(z)));

  const bodyHtml = `
    <p>Notes from the staff portal for you to follow up — ${notes.length} note${notes.length === 1 ? "" : "s"} about ${people.length} ${people.length === 1 ? "person" : "people"}.</p>
    ${people.map(p => `
      <div style="margin:18px 0 0;padding:14px 16px;border:1px solid #E5E7EB;border-radius:10px">
        <div style="font-weight:700;font-size:16px;margin-bottom:8px">${esc(p)}</div>
        ${groups.get(p)!.map(n => {
          const l = n.leave_request_id ? lv.get(n.leave_request_id) : null;
          return `<div style="margin:8px 0;padding-left:12px;border-left:3px solid #21409A">
            <div>${esc(n.body).replace(/\n/g, "<br>")}</div>
            <div style="font-size:12px;color:#6B7280;margin-top:3px">${d(n.created_at)}${l
              ? ` · about their ${esc(l.leave_type)} leave, ${d(l.start_date)}${l.end_date !== l.start_date ? "–" + d(l.end_date) : ""}${l.applied_at ? `, applied ${d(l.applied_at)}` : ""}` : ""}</div>
          </div>`;
        }).join("")}
      </div>`).join("")}
    <p style="margin-top:18px;font-size:13px;color:#4B5563">Reply to this email to answer HR.</p>`;

  const text = people.map(p => `${p}\n${groups.get(p)!.map(n => `  - ${n.body}`).join("\n")}`).join("\n\n");
  const subject = `Staff notes to follow up — ${notes.length} note${notes.length === 1 ? "" : "s"}`;
  const html = renderEmail({ title: "Notes to follow up", subtitle: `${people.length} ${people.length === 1 ? "person" : "people"}`, theme: "school", bodyHtml, contactEmail: HR_EMAIL });
  if (b.preview === true) return NextResponse.json({ ok: true, preview_html: html, subject, to, count: notes.length });

  if (!mailReady()) return NextResponse.json({ ok: false, error: "Email is not configured." }, { status: 503 });
  const r = await sendMail({ to: list, subject, html, text, from: "hr" });
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error || "The email did not go." }, { status: 502 });

  await g.admin.from("hr_note").update({ sent_at: new Date().toISOString(), sent_to: to }).in("id", notes.map(n => n.id));
  return NextResponse.json({ ok: true, sent_to: to, count: notes.length });
}
