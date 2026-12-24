import { Activity, Award, Banknote, Bell, Bug, Building2, ChartNoAxesColumn, ClipboardList, Database, Handshake, History, Image as ImageIcon, Inbox, Landmark, LayoutDashboard, Megaphone, MessageSquare, Newspaper, Percent, QrCode, Send, Settings, ShieldAlert, Table2, TrendingUp, Undo2, UserCheck, Users, UtensilsCrossed, Wallet, type LucideIcon } from "lucide-react";

export type AdminLink = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** One line under the page title: what a person does here. */
  about: string;
  /** Other words people type in the search. */
  words?: string;
  superAdminOnly?: boolean;
};

/** Every admin page, grouped by the job a person comes to do. The labels are also the page titles. */
export const ADMIN_NAV = [
  {
    title: "Today",
    links: [
      { label: "Dashboard", href: "/admin", icon: LayoutDashboard, about: "What needs you now, and how today is going.", words: "home start" },
      { label: "Updates", href: "/admin/updates", icon: Bell, about: "Messages Kadao sent to you.", words: "notifications alerts inbox" },
    ],
  },
  {
    title: "Money",
    links: [
      { label: "Payments", href: "/admin/payments", icon: QrCode, about: "Check that each GCash or Maya payment arrived, then confirm it. Kadao's QR codes are here too.", words: "qr gcash maya confirm wallet account number" },
      { label: "Refunds", href: "/admin/refunds", icon: Undo2, about: "Send money back to customers, and record that you did.", words: "cash-out return credit promo" },
      { label: "Payouts", href: "/admin/payouts", icon: Landmark, about: "Pay restaurants, stays and drivers what they earned.", words: "salary driver pay weekly send business" },
      { label: "Sales", href: "/admin/sales", icon: Wallet, about: "Kadao's own fees and every payment, by day.", words: "income revenue transactions csv" },
    ],
  },
  {
    title: "Safety",
    links: [
      { label: "Safety reports", href: "/admin/incidents", icon: ShieldAlert, about: "SOS calls, accidents and lost items. Answer the urgent ones first.", words: "incidents sos emergency accident lost" },
      { label: "Complaints", href: "/admin/disputes", icon: MessageSquare, about: "Problems about money, food orders and chats that wait for Kadao's answer.", words: "disputes claims overcharge chat" },
      { label: "Visitor photos", href: "/admin/visitor-photos", icon: ImageIcon, about: "Check photos from visitors before everyone can see them.", words: "pictures approve moderation" },
    ],
  },
  {
    title: "Partners",
    links: [
      { label: "Join requests", href: "/admin/leads", icon: Inbox, about: "Drivers, guides and businesses that asked to join. Call them, then invite them.", words: "access requests leads new partner" },
      { label: "Applications", href: "/admin/applications", icon: Handshake, about: "Check the papers partners sent, then approve or decline.", words: "documents papers approve" },
      { label: "Drivers", href: "/admin/drivers", icon: UserCheck, about: "Approve, pause and look up drivers and their papers.", words: "driver queue verify license tricycle plate" },
      { label: "Guides", href: "/admin/guides", icon: Users, about: "Approve, pause and look up local guides.", words: "tour guide verify certificate" },
      { label: "Stays", href: "/admin/resorts", icon: Building2, about: "Resorts, hotels and homestays: listings, owners, permits and guest reviews.", words: "resorts hotel homestay rooms permit reviews" },
      { label: "Restaurants", href: "/admin/restaurants", icon: UtensilsCrossed, about: "Restaurant listings: approve, add an owner, check permits.", words: "food menu permit" },
      { label: "Kadao Trusted", href: "/admin/trusted", icon: Award, about: "Check papers for the gold Kadao Trusted badge.", words: "badge gold papers verify" },
    ],
  },
  {
    title: "Marketing",
    links: [
      { label: "Customer inquiries", href: "/admin/listing-inquiries", icon: Send, about: "Questions tourists sent about a listing. Pass them on to the business.", words: "listing inquiries messages questions" },
      { label: "Places to invite", href: "/admin/listing-leads", icon: Megaphone, about: "Businesses not on Kadao yet that tourists look at most.", words: "listing leads free listing sharers" },
      { label: "Visits we send", href: "/admin/traffic", icon: TrendingUp, about: "How many visitors and bookings Kadao brought to each business.", words: "traffic views clicks report" },
      { label: "Blog", href: "/admin/blog", icon: Newspaper, about: "Write and publish travel stories on kadao.app.", words: "articles posts news" },
    ],
  },
  {
    title: "Reports",
    links: [
      { label: "Analytics", href: "/admin/analytics", icon: ChartNoAxesColumn, about: "Bookings, trips, drivers and listings over time.", words: "charts statistics numbers" },
      { label: "Weekly report", href: "/admin/weekly-report", icon: ClipboardList, about: "One week on one page.", words: "summary print" },
      { label: "Bug reports", href: "/admin/bug-reports", icon: Bug, about: "Problems testers found in the app or website. Answer them and mark what is fixed.", words: "problems testers feedback screenshots errors" },
    ],
  },
  {
    title: "Setup",
    links: [
      { label: "Settings", href: "/admin/settings", icon: Settings, about: "Open or pause services, change the booking rules and the emergency numbers.", words: "operations rules pause open services emergency numbers sos time limits" },
      { label: "Ride prices", href: "/admin/rates", icon: Banknote, about: "What a ride costs, and extra places people can ride to.", words: "ride rates fare tricycle motorcycle car km places" },
      { label: "Kadao fees", href: "/admin/fees", icon: Percent, about: "What Kadao charges on top of a booking. ₱0 is fine.", words: "commission booking fee percent" },
      { label: "Users", href: "/admin/users", icon: Users, about: "Invite people, reset a password, suspend an account.", words: "accounts staff admin invite password role suspend" },
      { label: "Activity log", href: "/admin/activity", icon: History, about: "Who changed what, and when. Nobody can edit this list.", words: "history audit changes" },
      { label: "System check", href: "/admin/health", icon: Activity, about: "Is everything set up and working?", words: "platform health email status ready", superAdminOnly: true },
      { label: "All records", href: "/admin/data", icon: Table2, about: "Look up any saved record, and edit places, rooms and tours.", words: "data console table export destinations tours rooms", superAdminOnly: true },
      { label: "Demo data", href: "/admin/demo", icon: Database, about: "Start the test site again with sample data.", words: "reset sample", superAdminOnly: true },
    ],
  },
] as const satisfies readonly { title: string; links: readonly AdminLink[] }[];

export type AdminSection = (typeof ADMIN_NAV)[number]["links"][number]["label"];

const ALL_LINKS: readonly AdminLink[] = ADMIN_NAV.flatMap((group): readonly AdminLink[] => group.links);

export const aboutSection = (section: AdminSection) => ALL_LINKS.find((link) => link.label === section)?.about;

/** True on the page itself and on the pages under it (`/admin/users/abc` belongs to Users). */
export const isCurrent = (href: string, pathname: string) => pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
