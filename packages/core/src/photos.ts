/**
 * Photos (decided 2026-12-25): the website and app make every photo smaller and leave out its hidden details (such as
 * where it was taken) before sending it. Papers and permits are documents: sent as they are, so small print stays readable.
 */
export const PHOTO = {
  /** The biggest photo a person may choose. */
  maxChosenBytes: 15 * 1024 * 1024,
  /** The biggest photo the server takes, after it was made smaller. */
  maxSentBytes: 5 * 1024 * 1024,
  /** Longest side sent, in pixels: enough to read a receipt or a screenshot. */
  maxSide: 1920,
  jpegQuality: 0.85,
} as const;

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const PHOTO_TOO_BIG = "Choose a photo under 15 MB.";
/** A photo of a paper, which is not made smaller (MAX_DOCUMENT_BYTES). */
export const PAPER_TOO_BIG = "Choose a photo under 10 MB.";
export const PHOTO_UNREADABLE = "This photo could not be read. Choose a JPG, PNG or WebP photo.";

/** The size to send a photo at: at most `maxSide` on its longest side, never enlarged. */
export function sentSize(width: number, height: number) {
  const scale = Math.min(1, PHOTO.maxSide / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
