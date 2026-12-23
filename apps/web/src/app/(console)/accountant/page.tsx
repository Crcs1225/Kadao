import { PageHeader, Section } from "@/components/ui/console-ui";

export const metadata = { title: "Cash-outs | Kadao" };

/** The accountant's own cash-out list is still to come (launch checklist, "Later"); a Kadao admin sends cash-outs until then. */
export default function AccountantPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Cash-outs" summary="Customers who asked for their Kadao credit in cash." />
      <Section title="Not open yet">
        <p className="text-sm text-muted">A Kadao admin sends cash-outs for now, from the admin Refunds page. You get an update when a customer asks for one. This page will list them once accountants can send them.</p>
      </Section>
    </div>
  );
}
