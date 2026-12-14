"use client";

import type { LucideIcon } from "lucide-react";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";

export type AdminSearchSection = { title: string; links: { label: string; href: string; icon: LucideIcon }[] };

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
        Go to page…
        <kbd className="ml-auto hidden rounded-md border border-line bg-cream px-1.5 text-[10px] font-semibold text-muted sm:inline">Ctrl K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Go to an admin page" description="Type a page name, then press Enter.">
        <CommandInput placeholder="Search admin pages…" />
        <CommandList>
          <CommandEmpty>No page with that name.</CommandEmpty>
          {sections.map((section) => (
            <CommandGroup key={section.title} heading={section.title}>
              {section.links.map(({ label, href, icon: Icon }) => (
                <CommandItem key={href} value={`${label} ${section.title}`} onSelect={() => { setOpen(false); router.push(href); }}>
                  <Icon aria-hidden="true" />
                  {label}
                  <CommandShortcut>{section.title}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </>
  );
}
