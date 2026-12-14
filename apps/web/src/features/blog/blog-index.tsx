import Link from "next/link";

import { blogList } from "@/lib/blog-data";

import { BlogCard } from "./blog-card";

const chip = "inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-bold transition-colors";

/** Featured posts, then the newest, with tag filters (links, so each filter has its own address). */
export async function BlogIndex({ tag }: { tag: string | null }) {
  const data = await blogList(tag);
  if (!data) return <p className="rounded-[2rem] bg-white p-8 text-muted">The blog can&apos;t load right now. Please try again in a moment.</p>;
  const known = !tag || data.tags.some((t) => t.name === tag);
  return (
    <div className="space-y-12">
      <nav aria-label="Filter posts by tag" className="flex flex-wrap gap-2">
        <Link href="/blog" aria-current={!tag ? "page" : undefined} className={`${chip} ${!tag ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-primary"}`}>All</Link>
        {data.tags.map((t) => (
          <Link key={t.name} href={`/blog?tag=${encodeURIComponent(t.name)}`} aria-current={tag === t.name ? "page" : undefined}
            className={`${chip} ${tag === t.name ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-primary"}`}>
            {t.name} <span className="ml-1.5 font-normal opacity-70">{t.count}</span>
          </Link>
        ))}
      </nav>
      {data.featured.length ? (
        <section aria-labelledby="featured-title">
          <h2 id="featured-title" className="mb-5 text-2xl font-extrabold tracking-tight">Featured</h2>
          <ul className="grid gap-6 lg:grid-cols-3">
            {data.featured.map((p, i) => <BlogCard key={p.slug} post={p} large={i === 0} />)}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby="newest-title">
        <h2 id="newest-title" className="mb-5 text-2xl font-extrabold tracking-tight">{tag ? `${tag}` : "Newest"}</h2>
        {data.posts.length ? (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{data.posts.map((p) => <BlogCard key={p.slug} post={p} />)}</ul>
        ) : (
          <p className="rounded-[2rem] bg-white p-8 text-muted">{!known ? "No posts with this tag yet." : data.featured.length ? "More stories are coming soon." : "Stories about Bolinao are coming soon."}</p>
        )}
      </section>
    </div>
  );
}
