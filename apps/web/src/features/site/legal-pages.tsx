import Link from "next/link";
import { BOOKING_SERVICES, CANCELLATION, RETENTION_DAYS } from "@kadao/core";
import { AdsSettings } from "./ads-settings";
import { AnalyticsSettings } from "./analytics-settings";

/**
 * Public legal pages. Plain-language drafts that describe how Kadao works today; the operator's
 * registration details and a contact email are added once available, and a lawyer reviews the
 * texts before the public launch.
 */

export const LEGAL_UPDATED = "25 December 2026";

/** Where people reach Kadao about these terms, their data, or a refund. */
export const SUPPORT_EMAIL = "support@kadao.app";

export const LEGAL_LINKS = [
  { href: "/terms", label: "Terms and conditions" },
  { href: "/privacy", label: "Privacy policy" },
  { href: "/refunds", label: "Refunds and cancellations" },
  { href: "/cookies", label: "Cookies and storage" },
  { href: "/delete-account", label: "Delete your account" },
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
        <p>Kadao connects travellers with local services: private rides by tricycle, motorcycle, car or boat, stays at resorts, hotels and transients, restaurant pre-orders and event places, and local guides. Kadao is a booking platform: the ride, the stay, the meal and the tour are provided by the driver, boat operator, place or guide, who is responsible for the service itself.</p>
        <p>Not every service is open in every town or at all times. A service marked &quot;Coming soon&quot; cannot be booked yet, and leaving your email for it is not a booking.</p>
      </> },
      { id: "listings", title: "Free listings", body: <>
        <p>Some resorts and restaurants on Kadao are free listings. We add them from public information so travellers can find them.</p>
        <ul>
          <li>A free listing is not a Kadao partner. It does not mean that the place works with Kadao, or that Kadao has checked or recommends it.</li>
          <li>You cannot book or pay a free listing through Kadao. If you send an inquiry, we pass your details to the place and it contacts you. An inquiry is not a booking, and what you then agree and pay is between you and the place. The same goes for guides shown with their own contacts and drivers shown with an &quot;Ask for a ride&quot; button: they are not booked or paid through Kadao.</li>
          <li>Details such as prices and hours may have changed. Ask the place before you travel.</li>
          <li>Is it your business? You can ask us to correct it, remove it, or hand it over to you: email <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary underline">{SUPPORT_EMAIL}</a>.</li>
        </ul>
      </> },
      { id: "accounts", title: "Your account", body: <>
        <ul>
          <li>Give true details and keep your sign-in private. You are responsible for bookings made from your account.</li>
          <li>You must be at least 18 years old to have a Kadao account. Children can travel with you, but an adult makes the booking and the payment.</li>
          <li>We may suspend an account that breaks these terms, puts someone at risk, or abuses refunds or promotions. You can ask why and ask for a review.</li>
        </ul>
      </> },
      { id: "prices", title: "Prices and payments", body: <>
        <ul>
          <li><strong>Rides:</strong> every ride is a private charter (arkila): one-way, two-way, half-day or whole-day. Kadao sets the price (per kilometre, or per package) and shows it before you book; you pay it in full online before the ride, and Kadao pays the driver. The driver may not take other passengers on your ride. Extras (waiting, overtime, extra kilometres) are paid in cash only if you agree to them in the app. A driver or passenger who breaks these rules breaches these terms; report it in the app.</li>
          <li><strong>Stays:</strong> you pay a deposit set by the place, plus Kadao&apos;s booking fee, after the place confirms; the rest is paid at check-in.</li>
          <li><strong>Restaurant pre-orders:</strong> you pay the whole order (and the restaurant&apos;s delivery fee, if delivered) plus Kadao&apos;s booking fee.</li>
          <li><strong>Suggested routes:</strong> booked as a half-day or whole-day ride, paid like any ride. Tour packages booked before 11 December 2026 keep their terms: Kadao&apos;s service fee online, the package price in cash to the driver.</li>
          <li><strong>Guides:</strong> you pay the guide in cash on the day, and Kadao&apos;s booking fee online once the guide accepts.</li>
          <li><strong>Paying by QR:</strong> pay only the GCash or Maya account shown on the payment page in Kadao, and the exact amount. Kadao&apos;s staff check each payment, so your booking is confirmed when they accept it, not the moment you send it. We never ask for your PIN, password or one-time code. A false or reused payment reference or screenshot can end your account.</li>
          <li>Online payments go to Kadao&apos;s GCash or Maya or through a licensed payment provider. The business&apos;s share is paid to the business; Kadao keeps only its fee. Kadao credit can pay a whole ride, and Kadao&apos;s fee on tours, stays and orders.</li>
        </ul>
      </> },
      { id: "cancellations", title: "Cancellations, no-shows and refunds", body: <p>Each booking type has its own rules, shown before you pay. They are summarised in <Link href="/refunds" className="font-semibold text-primary underline">Refunds and cancellations</Link>.</p> },
      { id: "safety", title: "Safety, boats and weather", body: <>
        <ul>
          <li>SOS in the app alerts Kadao and shares your position. It does not replace the emergency services: in danger, call <strong>911</strong> first. SOS and live location need a signal and may not work everywhere.</li>
          <li>Boat trips depend on the sea and the weather. A trip does not go when the Philippine Coast Guard or local authorities stop it, or when the operator finds it unsafe. If your operator cancels and no other can take you, you get everything you paid online back.</li>
          <li>Wear the life jacket or helmet you are given, and follow the safety instructions of the driver, boat operator or guide. They may refuse a trip that would be unsafe, for example with too many passengers.</li>
        </ul>
      </> },
      { id: "reviews", title: "Reviews, photos and messages", body: <>
        <ul>
          <li>Review only what you really used, honestly. Kadao does not sell reviews, and a business may not pay or reward you for a good one.</li>
          <li>What you post stays yours. You let Kadao show it on Kadao, with your first name and initial, for as long as it is posted. Post only photos you may share.</li>
          <li>We may remove anything false, abusive, unlawful or unrelated, or that shows another person&apos;s private details.</li>
        </ul>
      </> },
      { id: "conduct", title: "Safe and fair use", body: <>
        <ul>
          <li>Treat drivers, riders, guides, staff and other travellers with respect. Harassment, threats or unsafe behaviour can end your account.</li>
          <li>Use SOS and reports only for real issues. False reports that harm a driver or business are not allowed.</li>
          <li>Do not try to skip the driver line, avoid fees, copy listings, use bots or scripts on Kadao, or misuse another person&apos;s data.</li>
          <li>The phone number and messages you get for a booking are for that booking only. Do not use them to sell, advertise, or arrange rides outside Kadao.</li>
        </ul>
      </> },
      { id: "businesses", title: "Drivers, guides and businesses", body: <>
        <p>Drivers are independent operators under contract with Kadao and are verified (license and vehicle papers) before they take rides; guides are reviewed before they are listed; resorts, restaurants and event places are reviewed before they are listed. Businesses set their own prices, menus, rooms, deposits and terms within these rules and answer for their own service, permits, taxes and invoices. A separate agreement with Kadao may add to these terms for a driver or business.</p>
        <p>A <strong>Verified</strong> or <strong>Kadao Trusted</strong> badge means that Kadao checked certain papers and that they were current at that time. It is not a promise about the quality or safety of a service.</p>
      </> },
      { id: "liability", title: "Our responsibility", body: <>
        <p>We work to keep Kadao available, accurate and safe, but listings and services come from third parties and the platform may sometimes be unavailable. To the extent the law allows, Kadao is not liable for the acts of drivers, places or guides, or for indirect losses. Nothing in these terms limits your rights under the Consumer Act of the Philippines (RA 7394) or other laws that protect you.</p>
      </> },
      { id: "complaints", title: "Problems and complaints", body: <p>Tell us first: report it on the booking, or email <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary underline">{SUPPORT_EMAIL}</a> with your booking code. We look at what both sides say and at the records of the booking, and tell you what we decided and why. You can still take a complaint to the Department of Trade and Industry (DTI), another government office or the courts.</p> },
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
          <li><strong>Location:</strong> only when you use it: your SOS position, your position during a ride if you choose to share it, a driver&apos;s position during a trip (Kadao collects the driver&apos;s location to show the passenger where the driver is, even when the app is closed or not in use, shown by a &quot;sharing your location&quot; notice, until the trip ends), a rider&apos;s position during a delivery.</li>
          <li><strong>Applying to work with Kadao:</strong> your answers and photos of your papers (license, OR/CR, certificate or business permit). Only Kadao&apos;s admins see them. If you are not approved they are deleted after {RETENTION_DAYS.closedApplications} days; if you withdraw, at once.</li>
          <li><strong>Drivers:</strong> license and vehicle paper numbers with their expiry dates, and the GCash, Maya or bank account your pay is sent to.</li>
          <li><strong>Saved rides:</strong> the places, date and time of a ride you ask us to remind you about. Deleted {RETENTION_DAYS.remindedRides} days after the reminder, or {RETENTION_DAYS.savedRides} days after you save it. You can remove it at any time.</li>
          <li><strong>Messages:</strong> what you write in a booking chat with your driver, resort or restaurant, and whom you block there.</li>
          <li><strong>Problem reports:</strong> if you use Report a problem to tell us about a fault in the app or website: what you write, your phone model, the app version and up to 3 screenshots, saved with your account. We use them only to find and fix the problem and to answer you. Only Kadao&apos;s admins see them. Please hide passwords and other people&apos;s details in a screenshot before you send it.</li>
          <li><strong>Inquiries to a free listing:</strong> your name, mobile number, dates, guests and message. With your consent we pass them to that resort or restaurant. They are deleted after {RETENTION_DAYS.listingInquiries} days.</li>
          <li><strong>Asking to work with Kadao:</strong> your name, mobile number, email, business name and message, used only to contact you. Deleted {RETENTION_DAYS.closedAccessRequests} days after we close the request.</li>
          <li><strong>Visit counts on the website (optional):</strong> if you allow it, we count listing views, contact taps and shared-link visits using a random browser ID and the referring site or campaign tags. Visit records are deleted after {RETENTION_DAYS.listingLeads} days.</li>
          <li><strong>Visit counts in the app:</strong> the app counts when you open a resort or restaurant or tap one of its contact links, so we can show a business how many people found it on Kadao. It uses a random ID kept on your phone. We do not save your name or account with these counts, and we do not use them for ads. Visit records are deleted after {RETENTION_DAYS.listingLeads} days.</li>
          <li><strong>Ads on our blog (optional):</strong> only if you allow it, our blog pages load Google AdSense. Google and its ad partners may then use cookies, your IP address and the blog page you are reading to show and measure ads. Other Kadao pages, bookings and payments have no ads, and we never give Google your account or booking details for ads. Read <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">how Google uses data from sites that show its ads</a>.</li>
          <li><strong>Weekend Guide clicks:</strong> kept as daily totals for about a month.</li>
          <li><strong>Bolinao Weekend Guide:</strong> we use the email you provide to send the guide. If you allow analytics, we also record the referring site or campaign tags with your request. We keep your request for {RETENTION_DAYS.weekendGuide} days after we send the guide. If you separately confirm email updates, we keep your subscription for up to {RETENTION_DAYS.weekendGuideUpdates} days. The email preferences link lets you remove your address.</li>
          <li><strong>Check against bots:</strong> when you sign in or send a form, Cloudflare Turnstile may look at technical details of your browser or phone, such as its IP address, to tell people from bots. Kadao receives only whether the check passed.</li>
          <li><strong>&quot;Notify me&quot; for a service that is coming soon:</strong> your email. We send a link to confirm it, then one email when the service opens, and then delete it. Unconfirmed addresses are deleted after {RETENTION_DAYS.unconfirmedWaitlist} days, and every address after {RETENTION_DAYS.waitlist} days. A link in each email removes it at once.</li>
          <li><strong>Phone alerts:</strong> if you allow notifications in the app, a push token for your phone, so we can send your booking updates. It is removed when you sign out.</li>
        </ul>
      </> },
      { id: "use", title: "How we use it", body: <>
        <ul>
          <li>To make and manage bookings, and to let the driver, rider, guide or place contact you about them.</li>
          <li>For safety: SOS, incident reports and calling your emergency contact if needed. An SOS also goes to Kadao&apos;s admins by app, email or text message, with your name and mobile number.</li>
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
          <li>Google and its ad partners, on our blog only and only if you allow ads there. They use the data under their own policies.</li>
          <li>Service providers who run Kadao for us (hosting, sign-in, the check against bots, payments, email, an SMS provider that receives your mobile number and the text of a ride update if you do not use the app, and Expo and Google or Apple for phone alerts) process data for Kadao, not to sell it. Some of them keep or process data outside the Philippines.</li>
        </ul>
      </> },
      { id: "keep", title: "How long we keep it", body: <p>Precise SOS locations are deleted after {RETENTION_DAYS.sosLocations} days. Live trip and delivery positions are deleted when the trip ends. Chat messages are deleted after {RETENTION_DAYS.chatMessages} days. The file of a partner&apos;s expired permit or paper is deleted after {RETENTION_DAYS.expiredPapers} days. Messages you send to a place that is not a Kadao partner yet are deleted after {RETENTION_DAYS.listingInquiries} days. Applications to work with Kadao that were not approved are deleted, with their papers, after {RETENTION_DAYS.closedApplications} days. Copies of the emails we send are deleted from Kadao after {RETENTION_DAYS.sentEmails} days. Photos in a refund claim are deleted {RETENTION_DAYS.claimPhotos} days after the claim ends. Problem reports and their screenshots are deleted {RETENTION_DAYS.closedBugReports} days after we mark the problem fixed or closed, or at once when you delete your account. Booking and payment records, including payment screenshots, are kept as long as tax and accounting rules require. You can delete optional details from your account at any time.</p> },
      { id: "rights", title: "Your rights", body: <p>You can ask to see, correct, download or delete your personal data, object to its use, and withdraw consent. You can also file a complaint with the National Privacy Commission. Many details can be changed directly on your <Link href="/dashboard/account" className="font-semibold text-primary underline">account page</Link>; to delete your account, see <Link href="/delete-account" className="font-semibold text-primary underline">Delete your account</Link>; for anything else, email <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary underline">{SUPPORT_EMAIL}</a>.</p> },
      { id: "security", title: "Security", body: <p>Data is encrypted in transit, access is limited by role, and sensitive fields are hidden in admin tools. Kadao never sees or stores your card number, or your GCash or Maya PIN. If a breach affects you, we tell you and the National Privacy Commission as the law requires.</p> },
    ]} />
  );
}

/** Ride cancellation numbers are the default Super Admin settings (freeCancelHours 24, lateCancelPercent 50): update this text if they change. */
export function RefundsPage() {
  return (
    <LegalPage title="Refunds and cancellations" intro="What happens to your money when plans change. The exact rule for your booking is always shown before you pay." sections={[
      ...BOOKING_SERVICES.map((id) => ({ id, title: CANCELLATION[id].title, body: <ul>{CANCELLATION[id].rules.map((rule) => <li key={rule}>{rule}</li>)}</ul> })),
      { id: "credit", title: "Kadao credit and cash-out", body: <p>Refunds go back to the GCash or Maya you paid with, or to Kadao credit if you choose; any part paid with credit comes back as credit. Credit is used first when you pay: it can pay a whole ride, and Kadao&apos;s fee on tours, stays and orders. You can ask to cash it out from your <Link href="/dashboard/wallet" className="font-semibold text-primary underline">wallet</Link>: Kadao sends it to your own GCash, Maya or bank account and gives you the transfer reference. Promo credit that Kadao gives you pays for bookings only and cannot be cashed out; if you cancel a booking paid with it, it comes back as promo credit.</p> },
    ]} />
  );
}

/** Public page Google Play asks for: how to delete a Kadao account without the app. Keep it in step with me.deleteAccount. */
export function DeleteAccountHelpPage() {
  return (
    <LegalPage title="Delete your account" intro="You can delete your Kadao account and personal data at any time, without the app if you no longer have it." sections={[
      { id: "how", title: "How to delete it", body: <>
        <ul>
          <li><strong>In the Kadao app:</strong> open your profile, tap <strong>Delete account</strong>, type DELETE and confirm.</li>
          <li><strong>On this website:</strong> sign in, open your <Link href="/dashboard/account" className="font-semibold text-primary underline">account page</Link> and choose <strong>Delete account</strong>.</li>
          <li><strong>By email:</strong> write to <a href={`mailto:${SUPPORT_EMAIL}?subject=Delete%20my%20Kadao%20account`} className="font-semibold text-primary underline">{SUPPORT_EMAIL}</a> from the email of your account, with the subject &quot;Delete my Kadao account&quot;. We may ask a question to make sure it is you.</li>
        </ul>
        <p>Accounts of drivers, guides, resorts, restaurants and staff are closed by Kadao, so that bookings and pay are settled first. Ask in the app or by email.</p>
      </> },
      { id: "deleted", title: "What is deleted", body: <p>Your name, email, mobile number, photo, address, emergency contact, favorites, saved rides, notifications, messages you sent to places that are not Kadao partners yet, photos in your reviews, photos of places you shared, applications with their papers, problem reports with their screenshots, and your sign-in. If you once worked as a driver or guide: your license, vehicle and certificate details, and your guide profile too. This cannot be undone.</p> },
      { id: "kept", title: "What is kept", body: <>
        <p>These stay without your name:</p>
        <ul>
          <li>Records of bookings and payments, with the notes you wrote in them, for as long as tax and accounting rules require.</li>
          <li>The stars and words of your reviews.</li>
          <li>Trip reports, SOS alerts and refund cases, for safety and disputes. Precise SOS locations are deleted after {RETENTION_DAYS.sosLocations} days, and photos in a refund claim {RETENTION_DAYS.claimPhotos} days after it ends.</li>
          <li>Chat messages, until they are {RETENTION_DAYS.chatMessages} days old.</li>
        </ul>
        <p>If you cashed out Kadao credit, or Kadao paid you as a driver or guide, those payment records also keep the account name and number the money went to.</p>
      </> },
      { id: "before", title: "Before you can delete it", body: <p>Finish or cancel bookings that are still open, wait for refunds or payments being checked, and cash out any Kadao credit. Promo credit is lost with the account.</p> },
    ]} />
  );
}

export function CookiesPage() {
  return (
    <LegalPage title="Cookies and storage" intro="Kadao uses browser storage for sign-in, site features, optional visit analytics and optional ads on our blog. This page is about the website. The privacy policy explains what the app counts." sections={[
      { id: "needed", title: "Needed to work", body: <ul><li><strong>Sign-in cookies</strong> keep you signed in securely. Without them you cannot use your account.</li><li><strong>Cloudflare Turnstile</strong> may run when you sign in or send a form, to keep bots out. It may keep a short-lived cookie or similar storage for that check. It is not used for ads.</li></ul> },
      { id: "device", title: "Stored on your device", body: <ul><li><strong>Restaurant cart:</strong> the cart is kept in this browser so it survives signing in. Clearing site data empties it.</li><li><strong>Optional analytics:</strong> if you allow it, Kadao uses a random browser ID, the referring site or campaign tags, and markers that prevent duplicate counts. The ID and attribution expire after 30 days. We use the data to count listing views, contact taps, and guide clicks. We may attach the attribution to a guide request you submit.</li><li><strong>Analytics preference:</strong> we remember your choice in this browser until you change it or clear site data.</li></ul> },
      { id: "ads", title: "Ads on our blog", body: <><p>Our blog may show ads from Google AdSense, only if you allow them. Google and its partners then use cookies and similar storage to show ads, limit how often you see one, and measure them. The ads may be based on your visits to this and other websites. No other part of Kadao loads ads. We remember your choice in this browser until you change it or clear site data.</p><p>You can turn off personalized ads in <a href="https://myadcenter.google.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">Google My Ad Center</a>, and read <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">how Google uses data from sites that show its ads</a>.</p></> },
      { id: "control", title: "Your choices", body: <><p>Declining analytics stops optional tracking and clears its data from this browser. You can also clear cookies and site data in your browser settings. Blocking sign-in cookies signs you out.</p><AnalyticsSettings /><AdsSettings /></> },
    ]} />
  );
}
