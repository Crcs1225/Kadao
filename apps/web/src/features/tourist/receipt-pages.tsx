"use client";

import { clockLabel, countOf, dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useQuery } from "convex/react";
import { ArrowLeft, MapPin, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { manilaDateTime, pesoExact } from "@/lib/format";

import { button } from "./tourist-ui";
import { PageLoading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type ReceiptProps = {
  title: string;
  back: string;
  reference: string;
  date: string;
  status: string;
  provider: string;
  details: string[];
  lines: { label: string; amount: number }[];
  total: number;
  totalLabel: string;
  method: string;
  note: string;
  rebook: string;
  rateGuide?: boolean;
};

function Receipt(props: ReceiptProps) {
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={props.back} className={button.outline}><ArrowLeft size={16} aria-hidden /> Back to booking</Link>
        <Button type="button" onClick={() => window.print()} size="lg"><Printer size={16} aria-hidden /> Print / save as PDF</Button>
      </div>
      <article className="space-y-8 rounded-[2.5rem] border border-line bg-white p-5 shadow-soft sm:p-10 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="mb-4 flex items-center gap-2 text-xl font-extrabold text-primary"><MapPin aria-hidden /> Kadao</p>
            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{props.title}</h1>
            <p className="mt-1 text-sm text-muted">Kadao booking record</p>
          </div>
          <div className="min-w-0 space-y-2 text-sm">
            <span className="inline-block rounded-full bg-success-soft px-3 py-1 font-bold text-success">{props.status}</span>
            <p className="break-all font-mono text-ink">{props.reference}</p>
            <p className="text-muted">{props.date}</p>
          </div>
        </header>
        <div className="grid gap-4 sm:grid-cols-2">
          <section className="break-words rounded-3xl bg-cream p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Trip provider</h2>
            <p className="mt-2 font-bold text-ink">{props.provider}</p>
          </section>
          <section className="break-words rounded-3xl bg-primary-soft p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Booking information</h2>
            <ul className="mt-2 space-y-1 text-sm text-ink">
              {props.details.map((detail, index) => <li key={index}>{detail}</li>)}
            </ul>
          </section>
        </div>
        <Table className="w-full text-sm">
          <TableHeader className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">
            <TableRow><TableHead scope="col" className="pb-3">Description of services</TableHead><TableHead scope="col" className="pb-3 text-right">Amount</TableHead></TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-line">
            {props.lines.map((line, index) => (
              <TableRow key={index} className="break-inside-avoid">
                <TableCell className="py-3 pr-3 font-semibold text-ink">{line.label}</TableCell>
                <TableCell className="whitespace-nowrap py-3 text-right">{pesoExact(line.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <p className="text-sm leading-relaxed text-muted">{props.note}</p>
          <section className="break-inside-avoid rounded-[2rem] bg-slate-900 p-5 text-white print:border print:border-line print:bg-white print:text-black">
            <h2 className="font-bold">{props.totalLabel}</h2>
            <p className="mt-1 text-3xl font-extrabold text-[#BDB2FF] print:text-black">{pesoExact(props.total)}</p>
            <p className="mt-3 text-sm">{props.method}</p>
          </section>
        </div>
      </article>
      <div className="mt-6 flex flex-wrap gap-3 print:hidden">
        {props.rateGuide && <Link href={props.back} className={button.outline}>Rate guide</Link>}
        <Link href={props.rebook} className={button.outline}>Book again</Link>
      </div>
    </div>
  );
}

export function BookingReceipt() {
  const { bookingId } = useParams<{ bookingId: Id<"bookings"> }>();
  const booking = useQuery(api.bookings.get, { bookingId });
  const back = `/dashboard/bookings/${bookingId}`;
  if (!booking) return <PageLoading label="Loading receipt…" />;
  const payment = booking.payment;
  if (!payment || booking.status === "cancelled") return <Link href={back}>Receipt unavailable. Return to booking.</Link>;

  const tour = booking.kind === "tour";
  const rebook = tour ? "/dashboard/tours" : booking.pickupPlace?.startsWith("boat:") ? (booking.destinationSlug ? `/dashboard/book?vehicle=boat&to=${booking.destinationSlug}` : "/dashboard/tours")
    : booking.pickupPlace && booking.destinationSlug
    ? `/dashboard/book?${new URLSearchParams({ from: booking.pickupPlace, to: booking.destinationSlug })}`
    : "/dashboard/book";
  // Demo-gateway payments carry a DEMO- reference; QR payments an admin confirmed are real.
  const demo = payment.reference.startsWith("DEMO-") ? " demo" : "";
  const method = { gcash: `GCash${demo}`, maya: `Maya${demo}`, credit: "Kadao credits", resort: "Billed to the resort" }[payment.method];
  const prepaid = booking.quote.prepaid === true;
  return (
    <Receipt title={tour ? "Tour receipt" : "Ride receipt"} back={back}
      status={payment.method === "resort" ? "Resort booking" : "Payment recorded"}
      reference={payment.reference} date={manilaDateTime(payment.recordedAt)}
      provider={booking.driver?.name ?? "Kadao driver"}
      details={[booking.destinationName, `Pickup: ${booking.pickup}`, ...(booking.tour?.stops.length ? [booking.tour.stops.join(", ")] : []), ...(booking.route ? [`Route: ${booking.route.stops.join(" → ")}`] : [])]}
      lines={[
        { label: prepaid ? "Ride fare" : "Cash fare to driver (separate)", amount: booking.quote.fare },
        { label: tour ? "Service fee" : "Booking fee", amount: booking.quote.bookingFee },
        ...(booking.quote.deposit ? [{ label: "Deposit", amount: booking.quote.deposit }] : []),
      ]}
      total={payment.amount + payment.creditApplied} totalLabel={prepaid ? "Paid" : "Booking payment recorded"}
      method={payment.creditApplied && payment.amount ? `${method}: ${pesoExact(payment.amount)} + Kadao credits: ${pesoExact(payment.creditApplied)}` : method}
      note={prepaid ? "Paid in full to Kadao before the ride; Kadao pays your driver. Extras you confirmed during the ride are paid in cash to the driver." : "The driver collects the fare separately. This receipt records the booking payment only."}
      rebook={rebook}
 />
  );
}

export function GuideReceipt() {
  const { guideBookingId } = useParams<{ guideBookingId: Id<"guideBookings"> }>();
  const booking = useQuery(api.guides.receipt, { guideBookingId });
  const back = `/dashboard/guides#${guideBookingId}`;
  if (booking === undefined) return <PageLoading label="Loading receipt…" />;
  if (!booking) return <Link href="/dashboard/guides">Receipt unavailable. Return to guide tours.</Link>;
  return (
    <Receipt title="Tour statement" back={back} status="Completed tour" reference={guideBookingId}
      date={`${dayText(booking.date, true)} · ${clockLabel(booking.startTime)} Manila time`} provider={booking.guide}
      details={[booking.guest, countOf(booking.groupSize, "guest")]} lines={booking.quote.lines}
      total={booking.quote.total} totalLabel="Quoted tour total" method="Paid directly to the guide, if collected"
      note={booking.itinerary ? `Itinerary: ${booking.itinerary}` : "The guide marked this tour complete."}
      rebook="/guides#local-guides" rateGuide
 />
  );
}
