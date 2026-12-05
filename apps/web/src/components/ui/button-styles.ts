/** Phones get 44 px tap targets, and dashboard actions can be more compact on desktop. */
const TAP = "min-h-11 md:min-h-0";

export const btn = {
  primary: `${TAP} rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white hover:bg-primary/85 disabled:opacity-50 disabled:hover:bg-primary`,
  outline: `${TAP} rounded-input border border-line px-3 py-1.5 text-sm font-semibold text-ink disabled:opacity-50`,
  danger: `${TAP} rounded-input bg-danger px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50`,
  soft: `${TAP} rounded-input bg-primary-soft px-3 py-1.5 text-sm font-semibold text-primary disabled:opacity-50`,
};
