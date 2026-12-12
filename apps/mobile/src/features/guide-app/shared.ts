import type { api } from '@kadao/backend/api';
import type { useQuery } from 'convex/react';

export type GuideDashboard = NonNullable<ReturnType<typeof useQuery<typeof api.guides.dashboard>>>;
export type GuideBooking = GuideDashboard['requests'][number];

export const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
export const requestLabel = (b: Pick<GuideBooking, 'request'>) =>
  b.request.kind === 'fullDay' ? 'Full-day package' : `${b.request.hours} h guiding${b.request.photoAddOn ? ' + photographer' : ''}`;
export const toPesos = (c: number | null) => (c === null ? '' : String(c / 100));
