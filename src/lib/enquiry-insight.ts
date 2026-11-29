// What Claude makes of one family: a line to read before ringing them, a
// chance that they join, the reasons for it, and the next thing to do.
//
// It is written automatically — when a note is added, when the card is
// opened after something has happened, and each morning for anything that
// moved overnight — so nobody has to remember to ask for it. It is kept in
// eurokids.enquiry_insight, apart from the enquiry, so writing it never
// makes a card say "last worked just now" about a family nobody touched.
//
// The rules Claude is held to are the ones that matter in a school office:
// read only what is recorded, never invent, never judge a family by who
// they are rather than by what they have said and done, and show the
// reasons so a person can disagree.

import type { SupabaseClient } from "@supabase/supabase-js";
import { ask, askJson, MODELS } from "@/lib/claude";

const SYSTEM = `You read the record of one preschool admission enquiry for EuroKids JMD Enclave in Undri, Pune, and tell the coordinator three things: what is going on, how likely the family is to join, and what to do next. The coordinator will read this in the thirty seconds before calling them.

Answer with ONE JSON object and nothing else:
{
  "summary": "one sentence, at most 35 words",
  "chance": 0-100,
  "band": "hot" | "warm" | "cool" | "cold",
  "reasons": [ { "sign": "+" | "-", "text": "at most 12 words" } ],
  "next_step": "one short instruction, at most 20 words"
}

summary — what they want, how far along they are, and anything they said that would be embarrassing to have forgotten: a worry, a date they are waiting on, a competitor, why they went quiet. If the record holds almost nothing, say so plainly.

chance — your honest estimate that this family pays and joins for the year they asked about. Calibrate against the base rate you are given. A walk-in who took a form and named a start date is well above it; a single missed call with nothing since is well below it. Do not cluster around 50 to avoid committing. Bands: hot 70+, warm 45-69, cool 20-44, cold under 20. A family marked won is 100 and hot; a family marked lost is 0 and cold unless something since says otherwise.

reasons — two to five, the things that actually moved your estimate, each marked + or -. Concrete and from the record: "Took the form and said they will return 2 Dec", "Hesitated at the fee", "No reply to three calls", "Lives two minutes away".

next_step — the single most useful next action, with a day if the record gives one.

Rules you must keep:
- Use ONLY what is in the record. Never invent a fee, a date, a programme, a worry, a reason or a reaction.
- Judge the family only by what they said and did. Never let a name, religion, community, language, gender, or the child's photograph affect anything you write.
- The society tier is the school's own note on the area and may hint at how comfortable the fee is. Treat it as one weak signal, never as the reason on its own, and say nothing about the family's means unless they or the notes said something about money.
- If a note mentions a child's health, development or a diagnosis, do not name it. Write "has specific needs — see notes" if it matters, and never count it against them.
- Plain Indian English. No emoji, no exclamation marks, no sales language.`;

export type Insight = {
  summary: string; chance: number; band: "hot" | "warm" | "cool" | "cold";
  reasons: { sign: "+" | "-"; text: string }[]; next_step: string;
};

const TIER_WORDS: Record<string, string> = {
  premium: "premium", upper_mid: "upper-middle", mid: "middle", budget: "budget",
};

const bandFor = (c: number): Insight["band"] => (c >= 70 ? "hot" : c >= 45 ? "warm" : c >= 20 ? "cool" : "cold");

// The record, written out as a person would brief a colleague.
async function brief(admin: SupabaseClient, id: number) {
  const tbl = admin.schema("eurokids");
  const [{ data: e }, { data: events }, { data: notes }, { data: calls }] = await Promise.all([
    tbl.from("v_enquiry").select("*").eq("id", id).maybeSingle(),
    tbl.from("enquiry_event").select("at, kind, summary").eq("enquiry_id", id).order("at", { ascending: true }).limit(60),
    tbl.from("enquiry_note").select("created_at, body, author").eq("enquiry_id", id).order("created_at", { ascending: true }).limit(40),
    tbl.from("call_log").select("started_at, direction, status, duration_s").eq("enquiry_id", id).order("started_at", { ascending: true }).limit(40),
  ]);
  if (!e) return null;

  // How the year is going, so "70%" means something.
  const { data: yr } = await tbl.from("enquiry").select("status").eq("academic_year", e.academic_year);
  const won = (yr || []).filter((r: { status: string }) => r.status === "won").length;
  const lost = (yr || []).filter((r: { status: string }) => r.status === "lost").length;
  const open = (yr || []).length - won - lost;
  // The current school year's figure is the steadiest base rate there is:
  // it is the most complete season on record. Worked out from the date, so
  // it moves on by itself each April.
  const now = new Date(), sy = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
  const curYear = `${String(sy).slice(2)}-${String(sy + 1).slice(2)}`;
  const { data: prev } = await tbl.from("enquiry").select("status").eq("academic_year", curYear);
  const pw = (prev || []).filter((r: { status: string }) => r.status === "won").length;
  const pl = (prev || []).filter((r: { status: string }) => r.status === "lost").length;

  const day = (s?: string | null) => (s ? String(s).slice(0, 10) : "");
  const today = new Date().toISOString().slice(0, 10);
  const lines = [
    `Today is ${today}.`,
    `Base rate: of ${prev?.length || 0} enquiries for ${curYear}, ${pw} have joined (${prev?.length ? Math.round((pw / prev.length) * 100) : 0}%), ${pl} were lost and the rest are still open. This family's year (${e.academic_year}) so far: ${won} joined, ${lost} lost, ${open} still open.`,
    "",
    `Child: ${e.child_name || "not recorded"}${e.dob ? `, born ${e.dob}` : ""}`,
    `Admission for academic year ${e.academic_year}. Programmes asked about: ${(e.programs || []).join(", ") || "none recorded"}`,
    `Parents recorded: ${[e.father_name ? "father" : null, e.mother_name ? "mother" : null].filter(Boolean).join(" and ") || "neither named"}; ${e.phone ? "phone on file" : "no phone"}; ${e.email ? "email on file" : "no email"}`,
    e.address ? `Lives at: ${e.address}` : "Address not recorded",
    e.society_name ? `Society: ${e.society_name}${e.society_tier ? ` — the school tags it ${TIER_WORDS[e.society_tier]}` : " — not tagged by the school"}` : null,
    `First contact ${day(e.first_contact_at)} via ${(e.sources || []).join(", ") || "unknown"}`,
    e.first_visit_at ? `Visited the school on ${day(e.first_visit_at)}` : "Has not visited the school",
    e.visit_at ? `A visit is booked for ${day(e.visit_at)}` : null,
    `Status: ${e.status}${(e.stages || []).length ? ` · stages: ${(e.stages || []).join(" → ")}` : ""}`,
    e.on_roster ? "Their phone number already appears on the school's roll (a sibling or a returning family)." : null,
    e.sentiment != null ? `Staff rated their keenness ${e.sentiment}/10` : null,
    e.follow_up_on ? `Follow-up set for ${e.follow_up_on}` : "No follow-up date set",
    e.lost_reason ? `Recorded as lost because: ${e.lost_reason}` : null,
    "",
    "What happened, in order:",
    ...(events || []).map((v: { at: string; kind: string; summary: string | null }) => `  ${day(v.at)} — ${v.summary || v.kind}`),
    (calls || []).length
      ? `\nCalls: ${(calls || []).length} logged, ${(calls || []).filter((c: { status: string }) => c.status === "missed").length} missed`
      : null,
    (notes || []).length ? "\nWhat staff wrote down:" : "\nNo notes have been written.",
    ...(notes || []).map((n: { created_at: string; body: string; author: string | null }) =>
      `  ${day(n.created_at)}${n.author ? ` (${n.author})` : ""}: ${n.body}`),
  ].filter(v => v !== null).join("\n");

  return { e, lines, activityAt: e.activity_at as string };
}

/**
 * Write Claude's reading of one enquiry, unless the one on file has already
 * read everything that has happened. `force` writes it regardless.
 */
export async function refreshInsight(admin: SupabaseClient, id: number,
  opts: { force?: boolean; actor?: string | null } = {}) {
  const tbl = admin.schema("eurokids");
  const b = await brief(admin, id);
  if (!b) throw new Error("No such enquiry.");

  if (!opts.force) {
    const { data: have } = await tbl.from("enquiry_insight").select("*").eq("enquiry_id", id).maybeSingle();
    if (have && have.chance != null && new Date(have.basis_at) >= new Date(b.activityAt)) {
      return { insight: have, fresh: false };
    }
  }

  const raw = await askJson<Partial<Insight>>({
    feature: "enquiry_insight", model: MODELS.write, maxTokens: 700,
    system: SYSTEM, user: b.lines, log: admin, actor: opts.actor ?? null, entityId: id,
  });

  // A model told to return 0-100 will occasionally return "65%" or 6.5.
  let chance = Math.round(Number(String(raw.chance ?? "").replace("%", "")));
  if (!Number.isFinite(chance)) chance = 50;
  if (chance > 0 && chance <= 1) chance = Math.round(chance * 100);
  chance = Math.max(0, Math.min(100, chance));
  if (b.e.status === "won") chance = 100;
  const clean = (s: unknown, n: number) => String(s ?? "").replace(/^["“']|["”']$/g, "").replace(/\s+/g, " ").trim().slice(0, n);
  const reasons = (Array.isArray(raw.reasons) ? raw.reasons : [])
    .map(r => ({ sign: r?.sign === "-" ? "-" : "+", text: clean(r?.text, 140) }))
    .filter(r => r.text).slice(0, 5);

  const row = {
    enquiry_id: id,
    summary: clean(raw.summary, 400) || null,
    chance,
    band: bandFor(chance),                 // ours, not the model's, so it always agrees with the number
    reasons,
    next_step: clean(raw.next_step, 200) || null,
    basis_at: b.activityAt,
    model: MODELS.write,
    at: new Date().toISOString(),
  };
  const { error } = await tbl.from("enquiry_insight").upsert(row, { onConflict: "enquiry_id" });
  if (error) throw new Error(error.message);
  return { insight: row, fresh: true };
}

// ── tidy a dictated note ──────────────────────────────────────────────────
const TIDY = `You clean up a note that a preschool coordinator dictated by voice into their admissions system. The dictation software mishears names, places and Hindi words, and runs sentences together.

Return ONLY the cleaned note — no preamble, no quotation marks around it, no commentary.

- Keep every fact, opinion and impression exactly as said. Do not add, soften, strengthen or summarise anything away.
- Fix what was obviously misheard. Local places and housing societies often come out wrong; if a word is plainly a mishearing of one of the names you are given, use that spelling. If you are not sure, leave the word as it was.
- Hindi or Hinglish spoken by the coordinator: write it in English. Words a parent said, quoted, can stay in Hindi (Latin script) inside quotation marks, with a short English meaning in brackets.
- Short paragraphs, plain Indian English, normal punctuation. No headings, no bullet points unless the speaker was clearly listing.`;

export async function tidyNote(admin: SupabaseClient, text: string, actor?: string | null) {
  const { data: socs } = await admin.schema("eurokids").from("society").select("name").limit(300);
  const places = [
    "Undri", "Mohammadwadi", "Handewadi", "NIBM Road", "NIBM Annexe", "Kondhwa", "Pisoli", "Hadapsar",
    "Wanowrie", "Salunke Vihar", "Kharadi", "Magarpatta", "Yewalewadi", "Kondhwa Budruk", "Katraj", "Lulla Nagar",
    ...(socs || []).map((s: { name: string }) => s.name),
  ];
  const out = await ask({
    feature: "note_tidy", model: MODELS.write, maxTokens: 1500, system: TIDY,
    user: `Names that may appear:\n${places.join(", ")}\n\nThe dictated note:\n${text}`,
    log: admin, actor: actor ?? null,
  });
  return out.replace(/^["“]|["”]$/g, "").trim();
}
