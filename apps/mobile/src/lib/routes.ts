import type { Href } from 'expo-router';

/**
 * The backend links rows (bookings, favorites) to web pages. This maps them to the app's screens;
 * null when the app has no screen for it yet (the row is still shown, just not tappable).
 */
export function mobileRoute(webHref: string): Href | null {
  const m = (re: RegExp) => webHref.match(re)?.[1] ?? null;
  let id: string | null;
  if ((id = m(/^\/dashboard\/restaurants\/events\/([^/?#]+)$/))) return { pathname: '/tourist/restaurants/event/[eventId]', params: { eventId: id } };
  if ((id = m(/^\/dashboard\/checkout\/stay\/([^/?#]+)$/))) return { pathname: '/tourist/resorts/checkout/[stayId]', params: { stayId: id } };
  if (webHref.startsWith('/dashboard/stays/requests')) return '/tourist/resorts/stays';
  if (webHref.startsWith('/dashboard/guides')) return '/tourist/guides/mine';
  if ((id = m(/^\/guides\/([^/?#]+)$/))) return { pathname: '/tourist/guides/[guideId]', params: { guideId: id } };
  if ((id = m(/^\/dashboard\/(?:checkout\/restaurant|restaurants\/orders)\/([^/?#]+)$/))) return { pathname: '/tourist/restaurants/order/[orderId]', params: { orderId: id } };
  if ((id = m(/^\/dashboard\/restaurants\/([^/?#]+)$/))) return { pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: id } };
  if (webHref === '/dashboard/restaurants') return '/tourist/restaurants';
  if ((id = m(/^\/dashboard\/stays\/([^/?#]+)$/))) return { pathname: '/tourist/resorts/[resortId]', params: { resortId: id } };
  if (webHref.startsWith('/dashboard/stays')) return '/tourist/resorts';
  if ((id = m(/^\/dashboard\/checkout\/([^/?#]+)$/))) return { pathname: '/tourist/checkout/[bookingId]', params: { bookingId: id } };
  if ((id = m(/^\/dashboard\/bookings\/([^/?#]+)$/))) return { pathname: '/tourist/booking/[bookingId]', params: { bookingId: id } };
  if (/^\/dashboard\/book(?:\?|$)/.test(webHref)) {
    const to = m(/[?&]to=([^&]+)/);
    return to ? { pathname: '/tourist/book-ride', params: { to: decodeURIComponent(to), ...(/[?&]vehicle=boat(?:&|$)/.test(webHref) ? { vehicle: 'boat' } : {}) } } : '/tourist/book-ride';
  }
  if ((id = m(/^\/dashboard\/tours(?:\/|\?tour=)([^/?#&]+)$/))) return { pathname: '/tourist/tours/[tourId]', params: { tourId: id } };
  return null;
}
