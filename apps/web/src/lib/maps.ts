/** A Google Maps link for a map pin (opens the app on phones), for riders and restaurants. */
export const pinMapsUrl = (pin: { lat: number; lng: number }) =>
  `https://www.google.com/maps/search/?api=1&query=${pin.lat.toFixed(6)},${pin.lng.toFixed(6)}`;
