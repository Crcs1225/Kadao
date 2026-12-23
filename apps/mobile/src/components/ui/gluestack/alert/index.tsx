'use client';
import { createAlert } from '@gluestack-ui/core/alert/creator';
import type { VariantProps } from '@gluestack-ui/utils/nativewind-utils';
import { tva, useStyleContext, withStyleContext } from '@gluestack-ui/utils/nativewind-utils';
import React from 'react';
import { Text, View } from 'react-native';

import { FONT } from '../../text';

const SCOPE = 'ALERT';

/** Kadao: soft tinted box with a coloured hairline. Icons are passed as children (lucide), not UIIcon. */
const alertStyle = tva({
  base: 'flex-row items-start gap-3 rounded-input border px-4 py-3',
  variants: {
    action: {
      info: 'border-accent/40 bg-accent/25',
      success: 'border-success/20 bg-success-soft',
      warning: 'border-warning/20 bg-warning-soft',
      error: 'border-danger/20 bg-danger-soft',
      muted: 'border-line bg-white',
    },
  },
});

const alertTextStyle = tva({
  base: 'flex-1 text-sm leading-5',
  parentVariants: {
    action: {
      info: 'text-on-accent',
      success: 'text-success',
      warning: 'text-warning',
      error: 'text-danger',
      muted: 'text-muted',
    },
  },
});

export const UIAlert = createAlert({
  Root: withStyleContext(View, SCOPE),
  Text: Text,
  Icon: View,
});

type IAlertProps = Omit<React.ComponentPropsWithoutRef<typeof UIAlert>, 'context'> & VariantProps<typeof alertStyle>;

const Alert = React.forwardRef<React.ComponentRef<typeof UIAlert>, IAlertProps>(function Alert({ className, action = 'info', ...props }, ref) {
  return <UIAlert className={alertStyle({ action, class: className })} context={{ action }} ref={ref} {...props} />;
});

type IAlertTextProps = React.ComponentPropsWithoutRef<typeof UIAlert.Text> & VariantProps<typeof alertTextStyle>;

const AlertText = React.forwardRef<React.ComponentRef<typeof UIAlert.Text>, IAlertTextProps>(function AlertText({ className, style, ...props }, ref) {
  const { action } = useStyleContext(SCOPE);
  return (
    <UIAlert.Text
      className={alertTextStyle({
        class: className,
        parentVariants: { action },
      })}
      {...props}
      style={[{ fontFamily: FONT.regular }, style]}
      ref={ref}
    />
  );
});

Alert.displayName = 'Alert';
AlertText.displayName = 'AlertText';

export { Alert, AlertText };
