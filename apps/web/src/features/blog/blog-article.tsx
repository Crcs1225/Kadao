import Link from "next/link";
import { notFound } from "next/navigation";

import { blogPost } from "@/lib/blog-data";
import { publicSiteUrl } from "@/lib/site-url";

import { BlogBody } from "./blog-body";
import { BlogCard, blogDate } from "./blog-card";
import { BlogShare } from "./blog-share";

/** One post: cover, title, date, text, sources and related posts, with schema.org data for search engines. */
export async function BlogArticle({ slug }: { slug: string }) {
  const post = await blogPost(slug);
  if (post === "missing") notFound();
  if (post === "down") return <p className="mx-auto max-w-3xl rounded-[2rem] bg-white p-8 text-muted">This story can&apos;t load right now. Please try again in a moment.</p>;
  const site = publicSiteUrl();
  const shareUrl = new URL(`/blog/${post.slug}`, site ?? "https://kadao.app").toString();
  const jsonLd = {
    "@context": "https://schema.org", "@type": "BlogPosting", headline: post.title, description: post.excerpt,
    datePublished: new Date(post.publishedAt).toISOString(), dateModified: new Date(post.updatedAt).toISOString(),
    ...(post.coverUrl || post.images.length ? { image: [post.coverUrl, ...post.images.map((i) => i.url)].filter(Boolean) } : {}), keywords: post.tags.join(", "),
    publisher: { "@type": "Organization", name: "Kadao" },
    ...(site ? { mainEntityOfPage: new URL(`/blog/${post.slug}`, site).toString() } : {}),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <article className="mx-auto max-w-3xl px-4 pb-16 pt-12 sm:px-6 sm:pt-20">
        <Link href="/blog" className="text-sm font-semibold text-primary hover:underline">← All stories</Link>
        <p className="mt-6 flex flex-wrap gap-2">
          {post.tags.map((t) => <Link key={t} href={`/blog?tag=${encodeURIComponent(t)}`} className="rounded-full bg-accent/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary hover:bg-accent/50">{t}</Link>)}
        </p>
        <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight text-ink sm:text-5xl">{post.title}</h1>
        <p className="mt-4 text-sm text-faint">{blogDate(post.publishedAt)} · {post.readMinutes} min read</p>
        <div className="mt-5"><BlogShare url={shareUrl} title={post.title} image={post.coverUrl} /></div>
        {post.coverUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={post.coverUrl} alt={post.coverAlt} className="mt-8 aspect-[16/9] w-full rounded-[2rem] object-cover" />
          : null}
        <div className="mt-10"><BlogBody body={post.body} images={post.images} /></div>
        <div className="mt-10 border-t border-line pt-6">
          <p className="mb-3 font-bold text-ink">Share this story</p>
          <BlogShare url={shareUrl} title={post.title} image={post.coverUrl} />
        </div>
        {post.sources.length ? (
          <section aria-labelledby="sources-title" className="mt-12 border-t border-line pt-6">
            <h2 id="sources-title" className="font-bold text-ink">Sources</h2>
            <ul className="mt-3 space-y-1 text-sm">
              {post.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline">{s.label}</a></li>)}
            </ul>
          </section>
        ) : null}
        <div className="mt-12 rounded-[2rem] bg-white p-6 shadow-soft">
          <p className="font-bold text-ink">Planning a trip to Bolinao?</p>
          <p className="mt-1 text-muted">Find a place to stay, a guide, or a ride on Kadao.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/resorts" className="inline-flex min-h-11 items-center rounded-full bg-primary px-6 font-bold text-white">Find a stay</Link>
            <Link href="/discover" className="inline-flex min-h-11 items-center rounded-full border border-line px-6 font-bold text-ink">Discover Bolinao</Link>
          </div>
        </div>
      </article>
      {post.related.length ? (
        <section aria-labelledby="related-title" className="px-4 pb-20 sm:px-6">
          <div className="mx-auto max-w-7xl">
            <h2 id="related-title" className="mb-5 text-2xl font-extrabold tracking-tight">More stories</h2>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{post.related.map((p) => <BlogCard key={p.slug} post={p} />)}</ul>
          </div>
        </section>
      ) : null}
    </>
  );
}

/** Title, description and share preview for a post (noindex when it is not published). */
export async function blogMetadata(slug: string) {
  const post = await blogPost(slug);
  if (post === "missing") return { title: "Story not found · Kadao", robots: { index: false } };
  if (post === "down") return { title: "Bolinao stories · Kadao", robots: { index: false } };
  // Share previews use the cover, else the first photo in the text.
  const shareImage = post.coverUrl ? { url: post.coverUrl, alt: post.coverAlt } : post.images[0] ? { url: post.images[0].url, alt: post.title } : null;
  const images = shareImage ? [shareImage] : undefined;
  return {
    title: `${post.title} · Kadao`, description: post.excerpt,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: { type: "article" as const, siteName: "Kadao", title: post.title, description: post.excerpt, url: `/blog/${post.slug}`, publishedTime: new Date(post.publishedAt).toISOString(), tags: post.tags, ...(images ? { images } : {}) },
    twitter: { card: images ? ("summary_large_image" as const) : ("summary" as const), title: post.title, description: post.excerpt },
  };
}
