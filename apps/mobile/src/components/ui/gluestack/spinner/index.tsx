'use client';
import { colors } from '@kadao/ui';
import React from 'react';
import { ActivityIndicator, type ActivityIndicatorProps } from 'react-native';

const TONE = { primary: colors.primary, white: colors.white, ink: colors.ink, danger: colors.danger, muted: colors.muted } as const;

/** gluestack Spinner, coloured from the Kadao palette by `tone`. */
const Spinner = React.forwardRef<React.ComponentRef<typeof ActivityIndicator>, Omit<ActivityIndicatorProps, 'color'> & { tone?: keyof typeof TONE }>(
  function Spinner({ tone = 'primary', focusable = false, 'aria-label': ariaLabel = 'Loading', ...props }, ref) {
    return <ActivityIndicator ref={ref} focusable={focusable} aria-label={ariaLabel} {...props} color={TONE[tone]} />;
  },
);

Spinner.displayName = 'Spinner';

export { Spinner };
