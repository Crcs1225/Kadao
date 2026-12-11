import Link from "next/link";

/**
 * Public legal pages. Plain-language drafts that describe how Kadao works today; the operator's
 * registration details and a contact email are added once available, and a lawyer reviews the
 * texts before the public launch.
 */

export const LEGAL_UPDATED = "9 December 2026";

/** Where people reach Kadao about these terms, their data, or a refund. */
export const SUPPORT_EMAIL = "support@kadao.app";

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
            Questions about these terms, your data or a refund? Email <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary underline">{SUPPORT_EMAIL}</a>. For safety, use <Link href="/guides#safety" className="font-semibold text-primary underline">Help and safety</Link> or SOS in the app.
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
          <li><strong>Tour packages:</strong> you pay Kadao&apos;s service fee online and the package price in cash to your driver.</li>
          <li><strong>Guides:</strong> you pay the guide in cash on the day.</li>
          <li>Online payments go to Kadao&apos;s GCash or Maya (by QR, confirmed by Kadao) or through a licensed payment provider. The business&apos;s share is paid to the business; Kadao keeps only its fee. Kadao credit can pay a whole ride, and Kadao&apos;s fee on tours, stays and orders.</li>
        </ul>
      </> },
      { id: "cancellations", title: "Cancellations, no-shows and refunds", body: <p>Each booking type has its own rules, shown before you pay. They are summarised in <Link href="/refunds" className="font-semibold text-primary underline">Refunds and cancellations</Link>.</p> },
      { id: "conduct", title: "Safe and fair use", body: <>
        <ul>
          <li>Treat drivers, riders, guides, staff and other travellers with respect. Harassment, threats or unsafe behaviour can end your account.</li>
          <li>Use SOS and reports only for real issues. False reports that harm a driver or business are not allowed.</li>
          <li>Do not try to skip the driver line, avoid fees, copy listings, or misuse another person&apos;s data.</li>
          <li>The phone number and messages you get for a booking are for that booking only. Do not use them to sell, advertise, or arrange rides outside Kadao.</li>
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
          <li><strong>Payments:</strong> amounts, method, the wallet or provider reference, and the receipt screenshot if you add one to a QR payment. Card and wallet log-ins stay with your wallet or the payment provider; Kadao never sees them.</li>
          <li><strong>Location:</strong> only when you use it: your SOS position, a driver&apos;s position during a trip (on the driver&apos;s phone this continues with the screen off, shown by a &quot;sharing your location&quot; notice, until the trip ends), a rider&apos;s position during a delivery.</li>
          <li><strong>Applying to work with Kadao:</strong> your answers and photos of your papers (license, OR/CR, certificate or business permit). Only Kadao&apos;s admins see them. If you are not approved they are deleted after 30 days; if you withdraw, at once.</li>
          <li><strong>Drivers:</strong> license and vehicle paper numbers with their expiry dates, and the GCash, Maya or bank account your pay is sent to.</li>
          <li><strong>Messages:</strong> what you write in a booking chat with your driver, resort or restaurant.</li>
          <li><strong>Phone alerts:</strong> if you allow notifications in the app, a push token for your phone, so we can send your booking updates. It is removed when you sign out.</li>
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
          <li>On a ride, you and your driver see each other&apos;s mobile number while the ride is accepted or under way, so you can call or text. It is hidden again when the ride ends.</li>
          <li>A booking chat is seen only by you and the other side of that booking. Kadao staff read it only if one of you reports it, and each look is logged.</li>
          <li>Businesses using Kadao Business see your contact details only for their own bookings, and for promotions only if you agree.</li>
          <li>Kadao staff see account details to help you and to keep the platform safe. Every look at hidden data in our admin tools is logged.</li>
          <li>Service providers who run Kadao for us (hosting, sign-in, payments, email, an SMS provider that receives your mobile number and the text of a ride update if you do not use the app, and Expo and Google or Apple for phone alerts) process data only on our instructions.</li>
        </ul>
      </> },
      { id: "keep", title: "How long we keep it", body: <p>Precise SOS locations are deleted after 30 days. Live trip and delivery positions are deleted when the trip ends. Chat messages are deleted after 90 days. Booking and payment records, including payment screenshots, are kept as long as tax and accounting rules require. You can delete optional details from your account at any time.</p> },
      { id: "rights", title: "Your rights", body: <p>You can ask to see, correct, download or delete your personal data, object to its use, and withdraw consent. You can also file a complaint with the National Privacy Commission. Many details can be changed directly on your <Link href="/dashboard/account" className="font-semibold text-primary underline">account page</Link>; for anything else, email <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary underline">{SUPPORT_EMAIL}</a>.</p> },
      { id: "security", title: "Security", body: <p>Data is encrypted in transit, access is limited by role, sensitive fields are hidden in admin tools, and payments go only through the licensed provider. If a breach affects you, we tell you and the National Privacy Commission as the law requires.</p> },
    ]} />
  );
}

/** Ride cancellation numbers are the default Super Admin settings (freeCancelHours 24, lateCancelPercent 50): update this text if they change. */
export function RefundsPage() {
  return (
    <LegalPage title="Refunds and cancellations" intro="What happens to your money when plans change. The exact rule for your booking is always shown before you pay." sections={[
      { id: "rides", title: "Private rides", body: <>
        <ul>
          <li>You pay the whole ride online. Before a driver accepts, cancel any time and get everything back.</li>
          <li>After a driver accepts, cancelling is free until <strong>24 hours before pickup</strong>. Later than that, the driver keeps <strong>50% of the fare</strong> for the time they kept free and Kadao keeps its fee; the rest comes back to you. The exact amounts are shown before you confirm.</li>
          <li>If no driver accepts in time, or your driver is late and you choose to cancel, you get everything back.</li>
          <li>If you are not at the pickup (no-show), the ride is not refunded and the driver is paid.</li>
          <li>Refunds go back to the GCash or Maya you paid with, or to Kadao credit if you choose. Any part you paid with credit comes back as credit.</li>
        </ul>
      </> },
      { id: "tours", title: "Tour packages", body: <>
        <ul>
          <li>Cancel before a driver accepts: Kadao&apos;s service fee goes back to how you paid, or to credit if you choose.</li>
          <li>The package price is paid in cash to the driver on the day, so there is nothing to refund online for it.</li>
        </ul>
      </> },
      { id: "restaurants", title: "Restaurant pre-orders", body: <>
        <ul>
          <li>Cancel any time before the kitchen starts <strong>cooking</strong>: full refund to your original payment method.</li>
          <li>If the restaurant declines, does not answer in time, or cancels after accepting: full refund.</li>
          <li>Once cooking starts, the order can no longer be cancelled and stays paid even if you do not come.</li>
          <li>If an order is never prepared, it is refunded in full automatically the next day.</li>
        </ul>
      </> },
      { id: "stays", title: "Stays", body: <>
        <ul>
          <li>Before you pay the deposit, you can withdraw a request or cancel at no cost. A request the place does not answer within a day closes by itself.</li>
          <li>If the place cancels a confirmed stay, everything you paid online goes back to how you paid, including Kadao&apos;s fee.</li>
          <li>After the deposit is paid, the payment is held until your stay is completed. To cancel, ask for a refund from My stays with your reason. Kadao checks with the place and decides; if approved, the stay is cancelled and the deposit and booking fee go back to how you paid.</li>
        </ul>
      </> },
      { id: "events", title: "Event places and guides", body: <p>Event inquiries are free; the place sends its own terms if it accepts. Guides are paid in cash on the day; cancel in the app before the tour. A guide who cannot make it cancels in the app and tells you why, and a request a guide does not answer within a day closes by itself.</p> },
      { id: "credit", title: "Kadao credit and cash-out", body: <p>Credit is used first when you pay: it can pay a whole ride, and Kadao&apos;s fee on tours, stays and orders. You can ask to cash it out from your <Link href="/dashboard/wallet" className="font-semibold text-primary underline">wallet</Link>: Kadao sends it to your own GCash, Maya or bank account and gives you the transfer reference. Promo credit that Kadao gives you pays for bookings only and cannot be cashed out; if you cancel a booking paid with it, it comes back as promo credit.</p> },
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
