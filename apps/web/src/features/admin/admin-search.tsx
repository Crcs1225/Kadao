"use client";

import type { LucideIcon } from "lucide-react";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";

export type AdminSearchSection = { title: string; links: readonly { label: string; href: string; icon: LucideIcon; about?: string; words?: string }[] };

/** Matches the start of a word, never scattered letters ("price" is not "Payments"); a page's own name counts most. */
export function matchPage(value: string, search: string, keywords: string[] = []): number {
  const typed = search.toLowerCase().replace(/-/g, " ").trim().split(/\s+/).filter(Boolean);
  const has = (text: string, word: string) => ` ${text.toLowerCase().replace(/-/g, " ")}`.includes(` ${word}`);
  if (typed.every((word) => has(value, word))) return 1;
  return typed.every((word) => has(`${value} ${keywords.join(" ")}`, word)) ? 0.5 : 0;
}

/** "Go to" search over the admin pages (shadcn/ui Command). Opens from the sidebar or with Ctrl+K / ⌘K. */
export function AdminSearch({ sections, shortcut = true }: { sections: AdminSearchSection[]; shortcut?: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!shortcut) return;
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((now) => !now);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shortcut]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-line bg-white px-3 text-sm text-muted transition hover:border-primary/30 hover:text-ink lg:min-h-10">
        <Search size={16} aria-hidden="true" />
        Find a page…
        <kbd className="ml-auto hidden rounded-md border border-line bg-cream px-1.5 text-[10px] font-semibold text-muted sm:inline">Ctrl K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Go to an admin page" filter={matchPage} description="Type what you want to do, for example refund or invite, then press Enter.">
        <CommandInput placeholder="What do you want to do?" />
        <CommandList>
          <CommandEmpty>Nothing found. Try another word.</CommandEmpty>
          {sections.map((section) => (
            <CommandGroup key={section.title} heading={section.title}>
              {section.links.map(({ label, href, icon: Icon, about, words }) => (
                <CommandItem key={href} value={label} keywords={[section.title, ...(words?.split(" ") ?? [])]} onSelect={() => { setOpen(false); router.push(href); }}>
                  <Icon aria-hidden="true" />
                  <span className="min-w-0"><span className="block">{label}</span>{about ? <span className="block truncate text-xs text-muted">{about}</span> : null}</span>
                  <CommandShortcut className="hidden sm:inline">{section.title}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </>
  );
}
