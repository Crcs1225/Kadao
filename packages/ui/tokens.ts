/** Same values as theme.css, for places that need JS values (gradients, icon colors). */
export const colors = {
  primary: "#3A86FF",
  primarySoft: "#EAF2FF",
  accent: "#BDB2FF",
  pink: "#FFD6E0",
  cream: "#FFF4F4",
  ink: "#111827",
  muted: "#6B7280",
  faint: "#9CA3AF",
  line: "#F3F4F6",
  white: "#FFFFFF",
  success: "#059669",
  warning: "#D97706",
  danger: "#DC2626",
  dangerSoft: "#FEF2F2",
  star: "#FACC15",
  /** Text and icons on lavender and on pink (the website's pairs). */
  onAccent: "#554398",
  onPink: "#9B3658",
  /** The website's "rider" pin. */
  rose: "#E85D75",
} as const;

export const gradients = {
  ride: [colors.primary, colors.accent],
  resort: [colors.pink, colors.cream],
  /** Colored headers with white text: the website's hero by day, its wallet by night. */
  day: ["#3A86FF", "#7C3AED"],
  night: ["#1D4ED8", "#6D28D9"],
  photoCaption: ["transparent", "rgba(0,0,0,0.8)"],
} as const;

/** Stays without a photo: three color pairs per kind (core stayLook), dark enough for a white icon. */
export const stayGradients = {
  resort: [["#3A86FF", "#BDB2FF"], ["#1D4ED8", "#3A86FF"], ["#3A86FF", "#7C3AED"]],
  hotel: [["#554398", "#BDB2FF"], ["#6D28D9", "#BDB2FF"], ["#554398", "#3A86FF"]],
  inn: [["#9B3658", "#E85D75"], ["#E85D75", "#BDB2FF"], ["#9B3658", "#7C3AED"]],
  transient: [["#059669", "#3A86FF"], ["#059669", "#BDB2FF"], ["#1D4ED8", "#059669"]],
} as const;

/** 135deg as start/end points for expo-linear-gradient. */
export const diagonal = { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } } as const;

/**
 * The map behind every live map: OpenStreetMap data from OpenFreeMap (free, also for business, no key; no
 * promise that it is always up). Any MapLibre style can replace it without code changes:
 * NEXT_PUBLIC_MAP_STYLE_URL on the website, EXPO_PUBLIC_MAP_STYLE_URL in the phone app.
 */
export const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
