import Link from "next/link";

import type { BlogCard as Card } from "@/lib/blog-data";

export const blogDate = (ms: number) => new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" }).format(ms);

/** One post in a list: cover, tags, title, excerpt, date and reading time. */
export function BlogCard({ post, large = false }: { post: Card; large?: boolean }) {
  return (
    <li className="overflow-hidden rounded-[2rem] bg-white shadow-soft">
      <Link href={`/blog/${post.slug}`} className="group block h-full">
        {post.coverUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={post.coverUrl} alt={post.coverAlt} loading="lazy" className={`w-full object-cover ${large ? "aspect-[16/9]" : "aspect-[4/3]"}`} />
          : <div aria-hidden className={`w-full bg-gradient-to-br from-accent/60 to-pink ${large ? "aspect-[16/9]" : "aspect-[4/3]"}`} />}
        <div className="p-5 sm:p-6">
          <p className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider text-primary">{post.tags.map((t) => <span key={t}>{t}</span>)}</p>
          <h3 className={`mt-2 font-extrabold tracking-tight text-ink group-hover:text-primary ${large ? "text-2xl sm:text-3xl" : "text-xl"}`}>{post.title}</h3>
          {post.excerpt ? <p className="mt-2 line-clamp-3 text-muted">{post.excerpt}</p> : null}
          <p className="mt-3 text-sm text-faint">{blogDate(post.publishedAt)} · {post.readMinutes} min read</p>
        </div>
      </Link>
    </li>
  );
}
