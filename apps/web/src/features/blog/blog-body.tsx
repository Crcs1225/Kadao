import { parseBlogBody, type BlogInline } from "@kadao/core";
import Link from "next/link";
import { Fragment } from "react";

function Inline({ parts }: { parts: BlogInline[] }) {
  return parts.map((part, i) => {
    if (part.href) {
      return part.href.startsWith("/")
        ? <Link key={i} href={part.href} className="font-semibold text-primary underline">{part.text}</Link>
        : <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-primary underline">{part.text}</a>;
    }
    return part.bold ? <strong key={i}>{part.text}</strong> : <Fragment key={i}>{part.text}</Fragment>;
  });
}

/** A post's text (the small Markdown subset in @kadao/core), rendered as plain elements: never raw HTML. */
export function BlogBody({ body }: { body: string }) {
  return (
    <div className="space-y-5 text-lg leading-relaxed text-ink">
      {parseBlogBody(body).map((block, i) => {
        if (!("items" in block)) {
          if (block.type === "h2") return <h2 key={i} className="pt-4 text-2xl font-extrabold tracking-tight"><Inline parts={block.content} /></h2>;
          if (block.type === "h3") return <h3 key={i} className="pt-2 text-xl font-bold"><Inline parts={block.content} /></h3>;
          return <p key={i}><Inline parts={block.content} /></p>;
        }
        const List = block.type === "ul" ? "ul" : "ol";
        return (
          <List key={i} className={`space-y-2 pl-6 ${block.type === "ul" ? "list-disc" : "list-decimal"}`}>
            {block.items.map((item, j) => <li key={j}><Inline parts={item} /></li>)}
          </List>
        );
      })}
    </div>
  );
}
