"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";

import { Card } from "@/components/ui/card";
import { AccountSettings } from "@/features/auth/account-settings";

import { PageTitle } from "./tourist-ui";

export function TouristAccount() {
  const profile = useQuery(api.me.profile, {});

  return (
    <div className="min-w-0">
      <PageTitle title="Your account">View your profile and manage your sign-in.</PageTitle>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card as="section" id="profile" aria-labelledby="profile-title" className="scroll-mt-20 space-y-3 p-5 sm:p-6">
          <h2 id="profile-title" className="text-xl font-extrabold text-ink">Your profile</h2>
          {profile ? (
            <dl className="space-y-2 text-sm">
              <div><dt className="text-muted">Name</dt><dd className="font-semibold">{profile.name}</dd></div>
              <div><dt className="text-muted">Sign-in ID</dt><dd className="break-all font-semibold">{profile.username}</dd></div>
            </dl>
          ) : <p role="status" className="text-sm text-muted">{profile === undefined ? "Loading profile…" : "Profile unavailable."}</p>}
        </Card>
        <div id="settings" className="scroll-mt-20"><AccountSettings /></div>
      </div>
    </div>
  );
}
