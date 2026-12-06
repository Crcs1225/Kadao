"use client";

import { api } from "@kadao/backend/api";
import type { Role } from "@kadao/core";
import { useQuery } from "convex/react";
import type { ReactNode } from "react";

import { btn } from "@/components/ui/console-ui";
import { NavigationLink } from "@/components/ui/navigation-link";

export function RoleInviteShortcut({ role, children }: { role: Role; children: ReactNode }) {
  const profile = useQuery(api.me.profile);
  if (profile?.activeRole !== "super_admin") return null;
  return <div className="mb-4 flex justify-end">
    <NavigationLink href={`/admin/users?inviteRole=${encodeURIComponent(role)}`} className={btn.primary}>{children}</NavigationLink>
  </div>;
}
