import { listingJsonLd, type ListingKind } from "@/lib/listing-seo";

/** schema.org data for one listing. Streams in after the page shell (the id comes from the URL). */
export async function ListingJsonLd({ kind, id }: { kind: ListingKind; id: Promise<string> }) {
  const data = await listingJsonLd(kind, await id);
  if (!data) return null;
  // "<" is escaped so text a business typed can never close the script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
