// A thank-you for a month without a single cut, and a bigger one for a month
// that was on time every day.
//
//   clean — no cuts at all. Lates were within the allowance, no LWP.
//   green — no cuts AND not one late mark: green every working day.
//
// Sent from hr@, one per person per month (staff_recognition is unique on
// that), and never with a rupee figure in it — this is about the month, not
// the money. The numbers that decide which one a person gets are worked out
// in the portal from the same reconciliation the report uses; this route
// re-checks that the two agree with the kind asked for.

import { NextRequest, NextResponse } from "next/server";
import { hrGate, staffAddress } from "@/lib/staff-auth";
import { renderEmail, esc, HR_EMAIL } from "@/lib/brand-email";
import { sendMail, mailReady } from "@/lib/mailer";

export async function POST(req: NextRequest) {
  const g = await hrGate(req);
  if (!g) return NextResponse.json({ ok: false, error: "Only HR or an admin can send this." }, { status: 403 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 }); }

  const employeeId = String(b.employee_id || "").trim();
  const month = String(b.month || "").trim();
  const kind = String(b.kind || "");
  const cuts = Number(b.cut_days), lates = Number(b.late_strikes), fullDays = Number(b.full_days);
  const note = String(b.note || "").replace(/\s+\n/g, "\n").trim().slice(0, 1500);
  const preview = b.preview === true;
  if (!employeeId || !/^\d{4}-\d{2}$/.test(month) || !["clean", "green"].includes(kind)) {
    return NextResponse.json({ ok: false, error: "Which person, which month, and which kind?" }, { status: 400 });
  }
  // Say it only if it is true.
  if (!(cuts === 0)) return NextResponse.json({ ok: false, error: "This month has cuts, so it is not a clean month." }, { status: 400 });
  if (kind === "green" && lates !== 0) return NextResponse.json({ ok: false, error: "There were late marks, so it is a clean month rather than a green one." }, { status: 400 });

  const { to, name } = await staffAddress(g.admin, employeeId);
  const first = (name || "there").split(/\s+/)[0];
  const monthLabel = new Date(month + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

  const green = kind === "green";
  const title = green ? "A perfect green month" : "A month with no cuts";
  const subject = green
    ? `${monthLabel}: on time, every single day — thank you, ${first}`
    : `${monthLabel}: not a single cut — thank you, ${first}`;
  const noteHtml = note ? `<div style="margin:18px 0;padding:14px 16px;border-left:4px solid ${green ? "#15803D" : "#C41A11"};background:${green ? "#F0FDF4" : "#FFF5F5"};border-radius:0 8px 8px 0">
      <div style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#4B5563;margin-bottom:6px">A note from us</div>
      ${esc(note).replace(/\n/g, "<br>")}</div>` : "";

  const bodyHtml = green ? `
      <p>Dear ${esc(first)},</p>
      <p style="font-size:17px;line-height:1.5"><strong>Every working day in ${esc(monthLabel)}, you were here on time.</strong>
         No late marks, no cuts, nothing to forgive — a whole month in green.</p>
      <p>That is rarer than it sounds. A child who walks in to find their teacher already there, ready and settled,
         starts the day differently, and so does everyone who works beside you. It does not go unnoticed.</p>
      ${noteHtml}
      <table role="presentation" style="width:100%;margin:20px 0;border-collapse:collapse"><tr>
        <td style="background:#F0FDF4;border-radius:10px;padding:14px;text-align:center;width:33%">
          <div style="font-size:26px;font-weight:800;color:#15803D">${Number.isFinite(fullDays) ? fullDays : "—"}</div><div style="font-size:12px;color:#4B5563">full days</div></td>
        <td style="width:8px"></td>
        <td style="background:#F0FDF4;border-radius:10px;padding:14px;text-align:center;width:33%">
          <div style="font-size:26px;font-weight:800;color:#15803D">0</div><div style="font-size:12px;color:#4B5563">late marks</div></td>
        <td style="width:8px"></td>
        <td style="background:#F0FDF4;border-radius:10px;padding:14px;text-align:center;width:33%">
          <div style="font-size:26px;font-weight:800;color:#15803D">0</div><div style="font-size:12px;color:#4B5563">cuts</div></td>
      </tr></table>
      <p>Thank you, ${esc(first)}. Let's make the next one green too.</p>`
    : `
      <p>Dear ${esc(first)},</p>
      <p style="font-size:17px;line-height:1.5"><strong>${esc(monthLabel)} closed with no cuts at all.</strong></p>
      <p>Thank you for being someone the school can count on. A clean month keeps classes steady and colleagues
         uncovered, and it is noticed.</p>
      ${noteHtml}
      <p>${lates > 0
        ? `You had ${lates} late mark${lates === 1 ? "" : "s"} this month, inside the allowance. A month with none at all is a <strong>green month</strong> — on time, every day — and we would love to send you that note next time.`
        : "Thank you again."}</p>`;

  const html = renderEmail({ title, subtitle: `${name || first} · ${monthLabel}`, theme: green ? "calm" : "celebration", bodyHtml, contactEmail: HR_EMAIL });
  if (preview) return NextResponse.json({ ok: true, preview_html: html, subject, to });

  if (!to) return NextResponse.json({ ok: false, error: `There is no email address for ${name || "this person"}. Link their staff-portal account first.` }, { status: 400 });
  if (!mailReady()) return NextResponse.json({ ok: false, error: "Email is not configured." }, { status: 503 });

  const { data: already } = await g.admin.from("staff_recognition").select("sent_at, kind")
    .eq("employee_id", employeeId).eq("month", month).maybeSingle();
  if (already && b.resend !== true) {
    return NextResponse.json({ ok: false, already_sent_at: already.sent_at,
      error: `${first} was already thanked for ${monthLabel}.` }, { status: 409 });
  }

  const text = `Dear ${first},\n\n${green
    ? `Every working day in ${monthLabel}, you were here on time. No late marks, no cuts — a whole month in green.`
    : `${monthLabel} closed with no cuts at all. Thank you for being someone the school can count on.`}${note ? `\n\n${note}` : ""}\n\nWith thanks,\nEuroKids JMD Enclave`;
  const r = await sendMail({ to: [to], subject, html, text, from: "hr" });
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error || "The email did not go." }, { status: 502 });

  await g.admin.from("staff_recognition").upsert(
    { employee_id: employeeId, month, kind, sent_to: to, sent_at: new Date().toISOString(), sent_by: g.userId, note: note || null },
    { onConflict: "employee_id,month" });
  return NextResponse.json({ ok: true, sent_to: to });
}
