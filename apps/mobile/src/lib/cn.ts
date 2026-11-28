import { twMerge } from 'tailwind-merge';

/**
 * Join class names; later classes win over earlier conflicting ones (e.g. a component's default
 * `text-ink` is replaced by a caller's `text-danger`). Without merging, CSS order decides — and
 * the caller's class can silently lose.
 */
export const cn = (...parts: (string | false | null | undefined)[]) => twMerge(parts.filter(Boolean).join(' '));
