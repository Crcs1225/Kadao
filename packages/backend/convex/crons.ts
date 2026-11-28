import { cronJobs } from "convex/server";

import { internal } from "./_generated/api";

const crons = cronJobs();

// Privacy: SOS coordinates are kept 30 days (docs/security/privacy.md).
crons.daily("purge old SOS locations", { hourUTC: 18, minuteUTC: 30 }, internal.safety.purgeOldSosLocations, {});

export default crons;
