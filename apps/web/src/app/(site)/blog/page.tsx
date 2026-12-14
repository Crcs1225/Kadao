import { cleanBlogTag } from "@kadao/core";
import type { Metadata } from "next";
import { Suspense } from "react";

import { BlogIndex } from "@/features/blog/blog-index";
import { Band, PageHero } from "@/features/site/site-parts";

export const metadata: Metadata = {
  alternates: { canonical: "/blog" },
  title: "Bolinao stories: history, trivia, food and places · Kadao",
  description: "Stories about Bolinao, Pangasinan: its history, trivia, local food, places to visit and where to stay.",
  openGraph: { type: "website", siteName: "Kadao", title: "Bolinao stories · Kadao", url: "/blog" },
};

async function Posts({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tag } = await searchParams;
  return <BlogIndex tag={typeof tag === "string" ? cleanBlogTag(tag) : null} />;
}

export default function Page({ searchParams }: PageProps<"/blog">) {
  return (
    <>
      <PageHero eyebrow="Kadao blog" title="Stories from" accent="Bolinao.">
        <p>History, trivia, local food, places to see and where to stay, from the people who know the town.</p>
      </PageHero>
      <Band title="Read" tint="bg-transparent">
        <Suspense fallback={<p className="text-muted">Loading stories…</p>}><Posts searchParams={searchParams} /></Suspense>
      </Band>
    </>
  );
}
