import Link from "next/link";

/**
 * Public legal pages. Plain-language drafts that describe how Kadao works today; the operator's
 * registration details and a contact email are added once available, and a lawyer reviews the
 * texts before the public launch.
 */

export const LEGAL_UPDATED = "30 November 2026";

export const LEGAL_LINKS = [
  { href: "/terms", label: "Terms and conditions" },
  { href: "/privacy", label: "Privacy policy" },
  { href: "/refunds", label: "Refunds and cancellations" },
  { href: "/cookies", label: "Cookies and storage" },
] as const;

type Section = { id: string; title: string; body: React.ReactNode };

function LegalPage({ title, intro, sections }: { title: string; intro: React.ReactNode; sections: Section[] }) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="text-sm font-bold tracking-widest text-primary uppercase">Legal</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">{title}</h1>
      <p className="mt-3 text-sm text-muted">Last updated {LEGAL_UPDATED} · Kadao is a brand of KBITSolutions</p>
      <div className="mt-6 max-w-3xl text-lg text-muted">{intro}</div>
      <div className="mt-10 grid items-start gap-10 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="On this page" className="rounded-[1.5rem] border border-line bg-white p-5 lg:sticky lg:top-24">
          <p className="mb-3 text-xs font-bold tracking-widest text-muted uppercase">On this page</p>
          <ol className="space-y-2 text-sm">
            {sections.map((s, i) => <li key={s.id}><a href={`#${s.id}`} className="text-ink hover:text-primary">{i + 1}. {s.title}</a></li>)}
          </ol>
          <p className="mt-5 mb-2 text-xs font-bold tracking-widest text-muted uppercase">Other policies</p>
          <ul className="space-y-2 text-sm">
            {LEGAL_LINKS.filter((l) => l.label !== title).map((l) => <li key={l.href}><Link href={l.href} className="text-primary hover:underline">{l.label}</Link></li>)}
          </ul>
        </nav>
        <div className="space-y-10">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-24 rounded-[2rem] border border-line bg-white p-6 sm:p-8">
              <h2 className="mb-3 text-xl font-extrabold text-ink">{i + 1}. {s.title}</h2>
              <div className="space-y-3 leading-relaxed text-ink [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">{s.body}</div>
            </section>
          ))}
          <p className="rounded-[1.5rem] bg-primary-soft p-5 text-sm text-ink">
            Questions about these terms or your data? Use <Link href="/guides#safety" className="font-semibold text-primary underline">Help and safety</Link> in the app or ask the Kadao team through your account.
          </p>
        </div>
      </div>
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalPage title="Terms and conditions" intro={<>These terms apply when you use Kadao, the all-in-one local travel platform operated by <strong>KBITSolutions</strong>, on the web or in the app: as a traveller, a driver, a guide, or a business such as a resort, restaurant or event place.</>} sections={[
      { id: "service", title: "What Kadao does", body: <>
        <p>Kadao connects travellers with local services: private tricycle rides, stays at resorts, hotels and transients, restaurant pre-orders and event places, and certified local guides. Kadao is a booking platform: the ride, the stay, the meal and the tour are provided by the driver, place or guide, who is responsible for the service itself.</p>
      </> },
      { id: "accounts", title: "Your account", body: <>
        <ul>
          <li>Give true details and keep your sign-in private. You are responsible for bookings made from your account.</li>
          <li>You must be at least 13 years old, and 18 to pay online or to register a business.</li>
          <li>We may suspend an account that breaks these terms, puts someone at risk, or abuses refunds or promotions. You can ask why and ask for a review.</li>
        </ul>
      </> },
      { id: "prices", title: "Prices and payments", body: <>
        <ul>
          <li><strong>Rides:</strong> every ride is a private charter (arkila): one-way, two-way, half-day or whole-day. Kadao sets the price (per kilometre, or per package) and shows it before you book; you pay it in full online before the ride, and Kadao pays the driver. The driver may not take other passengers on your ride. Extras (waiting, overtime, extra kilometres) are paid in cash only if you agree to them in the app. A driver or passenger who breaks these rules breaches these terms; report it in the app.</li>
          <li><strong>Stays:</strong> you pay a deposit set by the place, plus Kadao&apos;s booking fee, after the place confirms; the rest is paid at check-in.</li>
          <li><strong>Restaurant pre-orders:</strong> you pay the whole order (and the restaurant&apos;s delivery fee, if delivered) plus Kadao&apos;s booking fee.</li>
          <li><strong>Guides:</strong> you pay the guide in cash on the day.</li>
          <li>Online payments go through a licensed payment provider. The business&apos;s share is paid to the business; Kadao keeps only its fee. Kadao credit can pay Kadao&apos;s fees only.</li>
        </ul>
      </> },
      { id: "cancellations", title: "Cancellations, no-shows and refunds", body: <p>Each booking type has its own rules, shown before you pay. They are summarised in <Link href="/refunds" className="font-semibold text-primary underline">Refunds and cancellations</Link>.</p> },
      { id: "conduct", title: "Safe and fair use", body: <>
        <ul>
          <li>Treat drivers, riders, guides, staff and other travellers with respect. Harassment, threats or unsafe behaviour can end your account.</li>
          <li>Use SOS and reports only for real issues. False reports that harm a driver or business are not allowed.</li>
          <li>Do not try to skip the driver line, avoid fees, copy listings, or misuse another person&apos;s data.</li>
        </ul>
      </> },
      { id: "businesses", title: "Drivers, guides and businesses", body: <>
        <p>Drivers are independent operators under contract with Kadao and are verified (license and vehicle papers) before they take rides; guides must hold a valid LGU tourism certificate; resorts, restaurants and event places are reviewed before they are listed. Businesses set their own prices, menus, rooms, deposits and terms within these rules and answer for their own service, permits, taxes and invoices. Kadao Business tools (listings, bookings, customer records) are covered by a separate business agreement.</p>
      </> },
      { id: "liability", title: "Our responsibility", body: <>
        <p>We work to keep Kadao available, accurate and safe, but listings and services come from third parties and the platform may sometimes be unavailable. To the extent the law allows, Kadao is not liable for the acts of drivers, places or guides, or for indirect losses. Nothing in these terms limits your rights under the Consumer Act of the Philippines (RA 7394) or other laws that protect you.</p>
      </> },
      { id: "changes", title: "Changes and governing law", body: <p>We may update these terms; we tell you in the app before important changes take effect. These terms are governed by the laws of the Republic of the Philippines.</p> },
    ]} />
  );
}

export function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" intro={<>KBITSolutions, operator of Kadao, protects your personal data under the <strong>Data Privacy Act of 2012 (RA 10173)</strong>. We collect only what we need to run your bookings and keep you safe.</>} sections={[
      { id: "collect", title: "What we collect", body: <>
        <ul>
          <li><strong>Account:</strong> name, sign-in email or username, mobile number, and optionally a photo, birthday, home town or address, and an emergency contact.</li>
          <li><strong>Bookings:</strong> pickup and drop-off, dates, stays, orders, delivery address, notes, ratings and reports.</li>
          <li><strong>Payments:</strong> amounts, method and the provider&apos;s reference. Card and wallet details stay with the payment provider; Kadao never sees them.</li>
          <li><strong>Location:</strong> only when you use it: your SOS position, a driver&apos;s position during a trip, a rider&apos;s position during a delivery.</li>
        </ul>
      </> },
      { id: "use", title: "How we use it", body: <>
        <ul>
          <li>To make and manage bookings, and to let the driver, rider, guide or place contact you about them.</li>
          <li>For safety: SOS, incident reports and calling your emergency contact if needed.</li>
          <li>For payments, refunds, cash-outs, receipts and the records the law requires.</li>
          <li>To improve Kadao, using totals that do not identify you. The LGU sees only totals and incident counts, never names or contacts.</li>
        </ul>
      </> },
      { id: "share", title: "Who sees it", body: <>
        <ul>
          <li>Drivers, riders and places see your first name and what they need for your booking (for delivery, your address).</li>
          <li>Businesses using Kadao Business see your contact details only for their own bookings, and for promotions only if you agree.</li>
          <li>Kadao staff see account details to help you and to keep the platform safe. Every look at hidden data in our admin tools is logged.</li>
          <li>Service providers who run Kadao for us (hosting, payments, messages) process data only on our instructions.</li>
        </ul>
      </> },
      { id: "keep", title: "How long we keep it", body: <p>Precise SOS locations are deleted after 30 days. Live trip and delivery positions are deleted when the trip ends. Booking and payment records are kept as long as tax and accounting rules require. You can delete optional details from your account at any time.</p> },
      { id: "rights", title: "Your rights", body: <p>You can ask to see, correct, download or delete your personal data, object to its use, and withdraw consent. You can also file a complaint with the National Privacy Commission. Many details can be changed directly on your <Link href="/dashboard/account" className="font-semibold text-primary underline">account page</Link>.</p> },
      { id: "security", title: "Security", body: <p>Data is encrypted in transit, access is limited by role, sensitive fields are hidden in admin tools, and payments go only through the licensed provider. If a breach affects you, we tell you and the National Privacy Commission as the law requires.</p> },
    ]} />
  );
}

export function RefundsPage() {
  return (
    <LegalPage title="Refunds and cancellations" intro="What happens to your money when plans change. The exact rule for your booking is always shown before you pay." sections={[
      { id: "rides", title: "Rides and tours", body: <>
        <ul>
          <li>Cancel before a driver accepts: your booking fee goes back to the GCash or Maya you paid with. You can choose Kadao credit instead.</li>
          <li>If no driver accepts in time, or the driver does not come and you cancel, the booking ends and the fee goes back the same way.</li>
          <li>Any part you paid with Kadao credit comes back as credit.</li>
          <li>The fare is paid in cash to the driver at the trip, so there is nothing to refund online.</li>
        </ul>
      </> },
      { id: "restaurants", title: "Restaurant pre-orders", body: <>
        <ul>
          <li>Cancel any time before the kitchen starts <strong>cooking</strong>: full refund to your original payment method.</li>
          <li>If the restaurant declines or does not answer in time: full refund.</li>
          <li>Once cooking starts, the order can no longer be cancelled and stays paid even if you do not come.</li>
          <li>If an order is never prepared, it is refunded in full automatically the next day.</li>
        </ul>
      </> },
      { id: "stays", title: "Stays", body: <>
        <ul>
          <li>Before you pay the deposit, you can withdraw a request or cancel at no cost.</li>
          <li>After the deposit is paid, the payment is held until your stay is completed. To cancel, ask for a refund from My stays with your reason. Kadao checks with the place and decides; if approved, the stay is cancelled and the deposit and booking fee go back to how you paid.</li>
        </ul>
      </> },
      { id: "events", title: "Event places and guides", body: <p>Event inquiries are free; the place sends its own terms if it accepts. Guides are paid in cash on the day; cancel in the app before the tour.</p> },
      { id: "credit", title: "Kadao credit and cash-out", body: <p>Credit pays Kadao booking fees automatically. You can ask to cash it out from your <Link href="/dashboard/wallet" className="font-semibold text-primary underline">wallet</Link>: Kadao sends it to your own GCash, Maya or bank account and gives you the transfer reference.</p> },
    ]} />
  );
}

export function CookiesPage() {
  return (
    <LegalPage title="Cookies and storage" intro="Kadao uses only what it needs to work. We do not use advertising or tracking cookies." sections={[
      { id: "needed", title: "Needed to work", body: <ul><li><strong>Sign-in cookies</strong> keep you signed in securely. Without them you cannot use your account.</li></ul> },
      { id: "device", title: "Stored on your device", body: <ul><li><strong>Your restaurant cart</strong> is kept in this browser so it survives signing in. Clearing site data empties it.</li><li>The app may also remember small choices, such as a selected tab.</li></ul> },
      { id: "control", title: "Your choices", body: <p>You can clear cookies and site data in your browser settings at any time. Blocking sign-in cookies signs you out.</p> },
    ]} />
  );
}
