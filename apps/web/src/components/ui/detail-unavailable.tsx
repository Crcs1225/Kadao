import Link from "next/link";

import { cn } from "@/lib/cn";

import { Card } from "./card";
import { btn } from "./console-ui";

export function DetailUnavailable({ title, description, href, linkLabel }: {
  title: string;
  description: string;
  href: string;
  linkLabel: string;
}) {
  return (
    <Card className="mx-auto my-8 w-full max-w-md space-y-3 p-6 text-center">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="text-sm text-muted">{description}</p>
      <Link href={href} className={cn(btn.primary, "inline-flex items-center")}>{linkLabel}</Link>
    </Card>
  );
}
