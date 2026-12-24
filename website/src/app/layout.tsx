import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight } from "next/font/google";
import Header from "@/components/Header";
import Reveal from "@/components/Reveal";
import Crumbs from "@/components/Crumbs";
import { SCHOOL, admissionsYear } from "@/lib/local";
import "./globals.css";

// The two faces the current site uses: Inter Tight for headings, Inter for
// everything else. Loaded through next/font so they are served from our own
// domain and cannot shift the layout as they arrive.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const tight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://eurokidsjmdenclave.org"),
  title: {
    default: "EuroKids JMD Enclave | Best Preschool in Undri",
    template: "%s | EuroKids JMD Enclave",
  },
  description:
    `EuroKids JMD Enclave, Undri — preschool and day care in Pune. Est. 2017, 5,000 sq ft of play area. Admissions open for ${admissionsYear()}.`,
  openGraph: {
    type: "website",
    siteName: "EuroKids JMD Enclave",
    title: "EuroKids JMD Enclave | Best Preschool in Undri",
    description: `Preschool and day care in Undri, Pune. Admissions open for ${admissionsYear()}.`,
  },
  robots: { index: true, follow: true },
  // Without a manifest and an apple-touch-icon, Safari's "Add to Home Screen"
  // has nothing to add and does nothing at all when you tap it — which is
  // exactly what was happening on the reception iPad.
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "EuroKids", statusBarStyle: "default" },
  // Two different marks, deliberately. The tab carries the EuroKids logo,
  // because a parent with eleven tabs open should be able to find the school
  // by its badge. The home-screen icon is the blocks mark: a wide wordmark
  // crushed into a rounded square reads as a smudge at any size a phone uses.
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-96.png", sizes: "96x96", type: "image/png" },
    ],
    apple: [{ url: "https://saqefzgnvznuurupqpsw.supabase.co/storage/v1/object/public/site/brand/apple-touch-icon.png", sizes: "180x180" }],
  },
  alternates: { canonical: "/" },
  keywords: [
    "preschool in Undri", "playschool Undri Pune", "day care Undri",
    "EuroKids Undri", "nursery admission Pune", "preschool near Nyati",
    "best preschool Undri", "creche Undri Pune",
  ],
  other: { "geo.region": "IN-MH", "geo.placename": "Undri, Pune" },
};

export const viewport: Viewport = {
  themeColor: "#FCF8F6",
  width: "device-width",
  initialScale: 1,
  // Not locked: a parent who needs to zoom in to read the fee line should be
  // able to.
  maximumScale: 5,
};

// Who this is, in the form a search engine reads.
//
// A preschool is a local business before it is a website: the result a parent
// sees should carry the address, the phone number and the hours, not just a
// blue link. Every figure here is one the school already says out loud on its
// own pages — nothing is invented to decorate the markup.
const SCHOOL_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Preschool",
  name: "EuroKids JMD Enclave",
  alternateName: "EuroKids Undri",
  url: "https://eurokidsjmdenclave.org",
  logo: "https://saqefzgnvznuurupqpsw.supabase.co/storage/v1/object/public/site/brand/eurokids-logo.png",
  // A logo is a mark; `image` is what a result can actually show. Without it
  // Google has no picture it is allowed to use for this business, so the
  // listing falls back to whatever it scrapes. Points at our own OG endpoint,
  // which is generated and therefore cannot rot.
  image: "https://eurokidsjmdenclave.org/opengraph-image",
  telephone: SCHOOL.phoneHref.replace("tel:", ""),
  email: SCHOOL.email,
  foundingDate: SCHOOL.founded,
  parentOrganization: { "@type": "Organization", name: "EuroKids International" },
  // Taken from SCHOOL rather than retyped. This read "JMD Enclave, Undri"
  // while local.ts — the single source for these facts, and the version that
  // matches the Google Business Profile — says "Bungalow No 1, JMD Enclave,
  // Undri". A local listing is matched to a site partly on how exactly the
  // name, address and phone agree, so a short address here and the full one
  // on the contact page is a weaker match for no reason at all. Retyping is
  // how the drift happened; importing is how it stops.
  address: {
    "@type": "PostalAddress",
    streetAddress: SCHOOL.street,
    addressLocality: SCHOOL.locality,
    addressRegion: SCHOOL.region,
    postalCode: SCHOOL.postcode,
    addressCountry: "IN",
  },
  areaServed: ["Undri", "NIBM", "Mohammadwadi", "Pisoli", "Kondhwa", "Hadapsar"],
  // Coordinates let a search engine place the school on a map instead of
  // inferring it from the address line, which is what the "near me"
  // searches are resolved against.
  geo: { "@type": "GeoCoordinates", latitude: SCHOOL.lat, longitude: SCHOOL.lng },
  hasMap:
    "https://www.google.com/maps/search/?api=1&query=EuroKids+JMD+Enclave+Undri+Pune",
  award: SCHOOL.award,
  // The founder as a real entity, so an answer engine asked "who runs
  // EuroKids JMD Enclave" has a named person to return rather than
  // guessing from a directory listing. Name and role only — there is no
  // published biography to draw on and inventing one for a named person
  // is not something a school's own website should do.
  founder: {
    "@type": "Person",
    name: "Neeta Saxena",
    jobTitle: "Founder and Principal",
    worksFor: { "@type": "Preschool", name: SCHOOL.name },
  },
  // The same person again as the one in charge, because founder and
  // principal are different claims and an answer engine asked "who is the
  // principal of EuroKids Undri" reads this one. Name and role only — there
  // is no page behind it and no published biography to point at.
  employee: {
    "@type": "Person",
    name: "Neeta Saxena",
    jobTitle: "Principal",
  },
  slogan: "Choose the best.",
  sameAs: ["https://www.instagram.com/eurokidsjmdenclave/"],
  numberOfEmployees: { "@type": "QuantitativeValue", minValue: 10 },
  openingHoursSpecification: [{
    "@type": "OpeningHoursSpecification",
    dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    opens: "08:00", closes: "18:30",
  }],
  hasOfferCatalog: {
    "@type": "OfferCatalog",
    name: "Programmes",
    itemListElement: ["Play Group", "Nursery", "Euro Junior", "Euro Senior", "Day Care", "Summer Camp"]
      .map((n) => ({ "@type": "Offer", itemOffered: { "@type": "Service", name: n } })),
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${tight.variable}`}>
        {/* Structured data goes in the document, not in a tag manager: it has
            to be in the HTML the crawler is handed. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(SCHOOL_JSONLD) }}
        />
        <Reveal />
        <Header />
        <main id="main">
          <Crumbs />
          {children}
        </main>
        <footer className="foot">
          <div className="wrap">
            {/* The footer that is live on Framer, rebuilt. I had replaced it
                with a three-column link directory — address, "Come and see
                us", "More" — which is a sitemap, not a closing argument. The
                real one closes with the thing a parent is deciding about:
                admissions are open, here is why us, follow us. */}
            {/* The close of every page: the decision a parent is making,
                in the biggest type on the site, and the two ways to act on
                it. Then the facts that tip it, then the directory. */}
            <div className="foot-top">
              <p className="foot-kicker">EuroKids JMD Enclave · Undri, Pune</p>
              <h2 className="foot-cta">Admissions open<br /><span>{admissionsYear()}</span></h2>
              <div className="foot-do">
                <a className="foot-btn foot-btn-solid" href="/#visit">Book a visit</a>
                <a className="foot-btn" href={SCHOOL.phoneHref}>Call {SCHOOL.phone}</a>
                <a className="foot-btn" href={SCHOOL.whatsappHref} target="_blank" rel="noopener noreferrer">WhatsApp</a>
              </div>
            </div>

            <ul className="foot-stats">
              <li><b>{SCHOOL.award}</b><span>Award</span></li>
              <li><b>{SCHOOL.playArea}</b><span>Play area</span></li>
              <li><b>Since {SCHOOL.founded}</b><span>In JMD Enclave</span></li>
              <li><b>{SCHOOL.reviews}</b><span>Google reviews</span></li>
            </ul>

            <div className="foot-cols">
              <div>
                <h4>Visit</h4>
                <p>{SCHOOL.street}<br />{SCHOOL.locality} {SCHOOL.postcode}</p>
                <a href={SCHOOL.maps} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
              </div>
              <div>
                <h4>Contact</h4>
                <a href={SCHOOL.phoneHref}>{SCHOOL.phone}</a>
                <a href={`mailto:${SCHOOL.email}`}>{SCHOOL.email}</a>
                <a href={SCHOOL.instagram} target="_blank" rel="noopener noreferrer">Instagram</a>
              </div>
              <div>
                <h4>Parents</h4>
                <a href="/makeapayment">Make a payment</a>
                <a href="/programmes">Programmes</a>
                <a href="/daycare-in-undri">Day care</a>
                <a href="/faq">Questions parents ask</a>
              </div>
              <div>
                <h4>School</h4>
                <a href="/summercamp">Summer camp</a>
                <a href="/annual-function">Annual function</a>
                <a href="/contact-us">Contact us</a>
                <a href="https://admin.eurokidsjmdenclave.org/staff">For teachers</a>
              </div>
            </div>

            {/* Internal links, which are how a search engine finds the
                pages that are not in the top nav — and how a parent who
                landed on the refund policy from Google gets to the thing
                they were actually looking for. */}
            <nav className="foot-more" aria-label="More pages">
              <a href="/preschool-in-undri">Preschool in Undri</a>
              <a href="/daycare-in-undri">Day care in Undri</a>
              <a href="/preschool-in-mohammadwadi">Near Mohammadwadi &amp; NIBM</a>
              <a href="/programmes">Programmes</a>
              <a href="/faq">Questions parents ask</a>
              <a href="/how-to-choose-a-preschool-in-undri">Choosing a preschool</a>
              <a href="/safe-preschool-in-undri">Safety</a>
              <a href="/which-eurokids-in-undri">Which EuroKids</a>
              <a href="/preschool-for-2-year-olds-in-undri">For 2 year olds</a>
              <a href="/summercamp">Summer camp</a>
              <a href="/annual-function">Annual function</a>
              <a href="/contact-us">Contact</a>
            </nav>

            <div className="foot-rule" />
            <div className="foot-fine">
              <span>
                © {new Date().getFullYear()} Veena Educational Services.
                <br />
                An authorized franchise of EuroKids International.
              </span>
              <nav>
                <a href="/terms-conditions">Terms and Conditions</a>
                <a href="/refund-cancellation-policy">Refund Policy</a>
                <a href="/privacy-policy">Privacy Policy</a>
                <a href="/contact-us">Contact Us</a>
              </nav>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
