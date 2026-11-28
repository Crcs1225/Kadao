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
  star: "#FACC15",
} as const;

export const gradients = {
  ride: [colors.primary, colors.accent],
  resort: [colors.pink, colors.cream],
  photoCaption: ["transparent", "rgba(0,0,0,0.8)"],
} as const;

/** 135deg as start/end points for expo-linear-gradient. */
export const diagonal = { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } } as const;
