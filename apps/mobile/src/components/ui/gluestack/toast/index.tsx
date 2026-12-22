'use client';
import { createToastHook } from '@gluestack-ui/core/toast/creator';
import { tva } from '@gluestack-ui/utils/nativewind-utils';
import React from 'react';
import { Text, View, type ViewProps } from 'react-native';

import { FONT } from '../../text';

/** gluestack toast hook: `useToast().show({ placement: 'top', render: () => <Toast … /> })`. */
const useToast = createToastHook(View);

const toastStyle = tva({
  base: 'mx-4 mt-3 flex-row items-center gap-3 rounded-field border px-4 py-3 shadow-soft web:pointer-events-auto',
  variants: {
    action: {
      success: 'border-success/20 bg-white',
      error: 'border-danger/20 bg-white',
      info: 'border-line bg-white',
    },
  },
});
const toastTitleStyle = tva({ base: 'text-sm text-ink' });
const toastDescriptionStyle = tva({ base: 'text-xs text-muted' });

type ToastProps = ViewProps & { action?: 'success' | 'error' | 'info'; className?: string };
function Toast({ className, action = 'info', ...props }: ToastProps) {
  return <View accessibilityRole="alert" {...props} className={toastStyle({ action, class: className })} />;
}
const ToastTitle = ({ className, style, ...props }: React.ComponentProps<typeof Text>) => <Text {...props} className={toastTitleStyle({ class: className })} style={[{ fontFamily: FONT.bold }, style]} />;
const ToastDescription = ({ className, style, ...props }: React.ComponentProps<typeof Text>) => (
  <Text {...props} className={toastDescriptionStyle({ class: className })} style={[{ fontFamily: FONT.regular }, style]} />
);

export { Toast, ToastDescription, ToastTitle, useToast };
