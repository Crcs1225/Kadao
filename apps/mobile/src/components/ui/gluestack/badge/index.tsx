'use client';
import type { VariantProps } from '@gluestack-ui/utils/nativewind-utils';
import { tva, useStyleContext, withStyleContext } from '@gluestack-ui/utils/nativewind-utils';
import React from 'react';
import { Text, View } from 'react-native';

import { FONT } from '../../text';

const SCOPE = 'BADGE';

const badgeStyle = tva({
  base: 'flex-row items-center justify-center gap-1 self-start rounded-full px-3 py-1',
  variants: {
    variant: {
      default: 'bg-primary-soft',
      secondary: 'bg-accent',
      success: 'bg-success-soft',
      destructive: 'bg-danger-soft',
      outline: 'border border-line bg-white',
    },
  },
});

const badgeTextStyle = tva({
  base: 'text-[11px]',
  parentVariants: {
    variant: {
      default: 'text-primary',
      secondary: 'text-ink',
      success: 'text-success',
      destructive: 'text-danger',
      outline: 'text-ink',
    },
  },
});

const ContextView = withStyleContext(View, SCOPE);

type IBadgeProps = React.ComponentPropsWithoutRef<typeof ContextView> & VariantProps<typeof badgeStyle>;
function Badge({ children, variant = 'default', className, ...props }: { className?: string } & IBadgeProps) {
  return (
    <ContextView className={badgeStyle({ variant, class: className })} {...props} context={{ variant }}>
      {children}
    </ContextView>
  );
}

type IBadgeTextProps = React.ComponentPropsWithoutRef<typeof Text> & VariantProps<typeof badgeTextStyle>;

const BadgeText = React.forwardRef<React.ComponentRef<typeof Text>, IBadgeTextProps>(function BadgeText({ children, className, style, ...props }, ref) {
  const { variant: parentVariant } = useStyleContext(SCOPE);
  return (
    <Text
      ref={ref}
      className={badgeTextStyle({
        parentVariants: {
          variant: parentVariant,
        },
        class: className,
      })}
      {...props}
      style={[{ fontFamily: FONT.bold }, style]}>
      {children}
    </Text>
  );
});

Badge.displayName = 'Badge';
BadgeText.displayName = 'BadgeText';

export { Badge, BadgeText };
