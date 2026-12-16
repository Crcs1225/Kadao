import { describe, expect, it } from 'vitest';

import { mobileRoute } from './routes';

describe('mobileRoute: web links from the backend open the matching app screen', () => {
  it('maps stays, events and guides to their new screens', () => {
    expect(mobileRoute('/dashboard/checkout/stay/s1')).toEqual({ pathname: '/tourist/resorts/checkout/[stayId]', params: { stayId: 's1' } });
    expect(mobileRoute('/dashboard/stays/requests')).toBe('/tourist/resorts/stays');
    expect(mobileRoute('/dashboard/stays/r1')).toEqual({ pathname: '/tourist/resorts/[resortId]', params: { resortId: 'r1' } });
    expect(mobileRoute('/dashboard/restaurants/events/e1')).toEqual({ pathname: '/tourist/restaurants/event/[eventId]', params: { eventId: 'e1' } });
    expect(mobileRoute('/dashboard/guides')).toBe('/tourist/guides/mine');
    expect(mobileRoute('/guides/g1')).toEqual({ pathname: '/tourist/guides/[guideId]', params: { guideId: 'g1' } });
  });

  it('keeps the existing ride and restaurant links', () => {
    expect(mobileRoute('/dashboard/checkout/b1')).toEqual({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId: 'b1' } });
    expect(mobileRoute('/dashboard/restaurants/orders/o1')).toEqual({ pathname: '/tourist/restaurants/order/[orderId]', params: { orderId: 'o1' } });
    expect(mobileRoute('/dashboard/restaurants/x1')).toEqual({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: 'x1' } });
    expect(mobileRoute('/dashboard/tours?tour=t1')).toEqual({ pathname: '/tourist/tours/[tourId]', params: { tourId: 't1' } });
    expect(mobileRoute('/somewhere/else')).toBeNull();
  });

  it('opens the ride form for "Book again", with the place and boat kept', () => {
    expect(mobileRoute('/dashboard/book')).toBe('/tourist/book-ride');
    expect(mobileRoute('/dashboard/book?to=patar')).toEqual({ pathname: '/tourist/book-ride', params: { to: 'patar' } });
    expect(mobileRoute('/dashboard/book?vehicle=boat&to=patar')).toEqual({ pathname: '/tourist/book-ride', params: { to: 'patar', vehicle: 'boat' } });
    expect(mobileRoute('/dashboard/bookings/b1')).toEqual({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: 'b1' } });
  });
});
