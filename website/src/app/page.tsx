import Link from "next/link";
import CardMarquee from "@/components/CardMarquee";
import EnquiryForm from "@/components/EnquiryForm";
import { listCards, getSetting, mediaUrl } from "@/lib/site";
import { SCHOOL, HOURS, NEARBY, PROGRAMMES } from "@/lib/local";

// The home page, laid out like a school's website: who we are and how to
// reach us first, then the programmes, day care, a year of school life, the
// visit, and the questions parents ask. The reception tablet has its own
// page at /kiosk, so nothing here has to double as an intake form.
//
// Every fact comes from lib/local.ts, so this page cannot disagree with the
// rest of the site.
export const revalidate = 60;

export default async function Home() {
  const [cards, seconds] = await Promise.all([listCards(), getSetting("marquee_seconds", "55")]);
  const art = cards.filter((c) => c.artwork_path).slice(0, 3);
  const preschool = PROGRAMMES.filter((p) => p.slug !== "day-care");
  const daycare = PROGRAMMES.find((p) => p.slug === "day-care");

  return (
    <>
      {/* ── hero ── */}
      <section className="hx">
        <div className="wrap hx-in">
          <div className="hx-copy">
            <p className="eyebrow" data-reveal>Preschool &amp; day care · Undri, Pune</p>
            <h1 className="hx-title" data-reveal style={{ ["--i" as string]: 1 }}>
              A school your child is happy to walk into.
            </h1>
            <p className="lead" data-reveal style={{ ["--i" as string]: 2 }}>
              Play Group to Senior KG, and day care until 6:30 PM — at JMD Enclave, opposite Marvel Isola,
              since {SCHOOL.founded}.
            </p>
            <div className="hx-do" data-reveal style={{ ["--i" as string]: 3 }}>
              <a href="#visit" className="btn btn-solid">Book a visit</a>
              <a href={SCHOOL.phoneHref} className="btn btn-quiet">Call {SCHOOL.phone}</a>
            </div>
          </div>
          <div className="hx-art" aria-hidden="true">
            {art.map((c, i) => (
              <img key={c.id} src={mediaUrl(c.artwork_path)!} alt="" className={`hx-card hx-card-${i}`}
                   loading={i === 0 ? "eager" : "lazy"} />
            ))}
          </div>
        </div>
      </section>

      {/* ── what parents check first ── */}
      <section className="facts" aria-label="At a glance">
        <div className="wrap facts-in">
          {[
            [SCHOOL.award, "EuroKids JMD Enclave"],
            [SCHOOL.playArea, "of play area"],
            [`Since ${SCHOOL.founded}`, "in JMD Enclave, Undri"],
            [`${SCHOOL.reviews} reviews`, "on Google"],
          ].map(([big, small], i) => (
            <div className="fact" key={big} data-reveal style={{ ["--i" as string]: i }}>
              <strong>{big}</strong><span>{small}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ── programmes ── */}
      <section className="blk" id="programmes">
        <div className="wrap">
          <div className="blk-head">
            <p className="eyebrow">Programmes</p>
            <h2>From the first day away from home to the year before Class 1</h2>
          </div>
          <div className="prog">
            {preschool.map((p, i) => (
              <Link href="/programmes" className="prog-card" key={p.slug} data-reveal style={{ ["--i" as string]: i }}>
                <span className="prog-age">{p.age}</span>
                <h3>{p.name}</h3>
                <p>{p.blurb}</p>
                <span className="prog-more">{p.hours} a day →</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── day care ── */}
      {daycare && (
        <section className="dc">
          <div className="wrap dc-in">
            <div>
              <p className="eyebrow eyebrow-light">Day care</p>
              <h2>For families where both parents work</h2>
              <p className="dc-lead">{daycare.blurb}</p>
              <div className="hx-do">
                <Link href="/daycare-in-undri" className="btn btn-light">How day care works</Link>
                <a href="#visit" className="btn btn-ghost-light">Come and see it</a>
              </div>
            </div>
            <ul className="dc-list">
              <li><strong>{daycare.age}</strong><span>ages</span></li>
              <li><strong>8:00 AM – 6:30 PM</strong><span>Monday to Saturday</span></li>
              <li><strong>One drop-off</strong><span>preschool and day care in the same building</span></li>
            </ul>
          </div>
        </section>
      )}

      {/* ── a year of school life ── */}
      {cards.length > 0 && (
        <section className="blk blk-tight" aria-labelledby="life">
          <div className="wrap blk-head">
            <p className="eyebrow">Life at school</p>
            <h2 id="life">Every festival, sports day and field trip</h2>
          </div>
          <CardMarquee cards={cards} seconds={Number(seconds) || 55} />
        </section>
      )}

      {/* ── visit ── */}
      <section className="visit" id="visit">
        <div className="wrap visit-in">
          <div className="visit-info">
            <p className="eyebrow">Visit us</p>
            <h2>Come and see the school</h2>
            <p className="lead">Any working day, no appointment needed. Ask to see the room your child would be in.</p>
            <dl className="visit-dl">
              <dt>Address</dt>
              <dd>{SCHOOL.street}, {SCHOOL.locality} {SCHOOL.postcode}<br />
                <a href={SCHOOL.maps} target="_blank" rel="noopener">Open in Google Maps →</a></dd>
              <dt>Timings</dt>
              <dd>{HOURS.map((h) => <span key={h.what} className="visit-h"><b>{h.what}</b> {h.when}</span>)}</dd>
              <dt>Talk to us</dt>
              <dd><a href={SCHOOL.phoneHref}>{SCHOOL.phone}</a> · <a href={SCHOOL.whatsappHref} target="_blank" rel="noopener">WhatsApp</a><br />
                <a href={`mailto:${SCHOOL.email}`}>{SCHOOL.email}</a></dd>
            </dl>
          </div>
          <div className="visit-form" id="enquire">
            <h3 className="visit-form-h">Tell us about your child</h3>
            <p className="visit-form-sub">We will call you back to fix a time.</p>
            <EnquiryForm />
          </div>
        </div>
      </section>

      {/* ── questions ── */}
      <section className="blk" aria-labelledby="ask">
        <div className="wrap faq-wrap">
          <div className="blk-head">
            <p className="eyebrow">Questions</p>
            <h2 id="ask">What parents ask before they visit</h2>
          </div>
          <div className="faq">
            <details>
              <summary>How old does my child have to be?</summary>
              <p>Play Group takes children from about 1.5 years, and Senior KG runs to about 5.5. Day care takes
                children up to 10, including school-going children who come after their own school day.{" "}
                <Link href="/programmes">See the programmes</Link>.</p>
            </details>
            <details>
              <summary>What are the timings?</summary>
              <p>{HOURS.map((h) => `${h.what}: ${h.when}`).join(" · ")}. Day care runs past the end of the preschool
                morning, so one drop-off covers both. <Link href="/daycare-in-undri">More on day care</Link>.</p>
            </details>
            <details>
              <summary>Where exactly are you?</summary>
              <p>{SCHOOL.street}, {SCHOOL.locality} {SCHOOL.postcode} — opposite Marvel Isola and beside the Corinthians
                Club. Families come from {NEARBY.slice(0, -1).join(", ")} and {NEARBY[NEARBY.length - 1]}.{" "}
                <Link href="/preschool-in-undri">Parents in Undri</Link> ·{" "}
                <Link href="/preschool-in-mohammadwadi">Mohammadwadi</Link>.</p>
            </details>
            <details>
              <summary>Do we need an appointment to visit?</summary>
              <p>No. Come any working day between {HOURS.find((h) => h.what === "Office")?.when}.{" "}
                <Link href="/how-to-choose-a-preschool-in-undri">What to look for when you compare preschools</Link>.</p>
            </details>
            <details>
              <summary>Is this the EuroKids on Pisoli Road?</summary>
              <p>No. There is more than one EuroKids near Undri. We are the JMD Enclave branch, open since{" "}
                {SCHOOL.founded}. <Link href="/which-eurokids-in-undri">How to tell the Undri branches apart</Link>.</p>
            </details>
          </div>
          <p className="faq-more"><Link href="/faq">All questions →</Link></p>
        </div>
      </section>
    </>
  );
}
