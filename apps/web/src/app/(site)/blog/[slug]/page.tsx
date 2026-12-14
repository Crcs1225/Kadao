import type { Metadata } from "next";
import { Suspense } from "react";

import { BlogArticle, blogMetadata } from "@/features/blog/blog-article";

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  return await blogMetadata((await params).slug);
}

async function Article({ params }: { params: Promise<{ slug: string }> }) {
  return <BlogArticle slug={(await params).slug} />;
}

export default function Page({ params }: PageProps<"/blog/[slug]">) {
  return <Suspense fallback={<p className="mx-auto max-w-3xl px-4 pt-20 text-muted">Loading the story…</p>}><Article params={params} /></Suspense>;
}
