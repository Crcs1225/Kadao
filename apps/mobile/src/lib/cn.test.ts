import { describe, expect, it } from 'vitest';

import { cn } from './cn';

describe('cn (class merging)', () => {
  it('lets the caller override a default text color', () => {
    expect(cn('text-ink font-sans-bold', 'text-danger')).toBe('font-sans-bold text-danger');
  });
  it('keeps size and color as separate groups', () => {
    expect(cn('text-ink font-sans', 'text-sm')).toBe('text-ink font-sans text-sm');
    expect(cn('text-ink', 'text-[10px] text-muted')).toBe('text-[10px] text-muted');
  });
  it('lets a caller override a card background', () => {
    expect(cn('rounded-card bg-white p-5', 'bg-cream')).toBe('rounded-card p-5 bg-cream');
  });
});
