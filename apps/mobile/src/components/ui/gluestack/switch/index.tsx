'use client';
import { createSwitch } from '@gluestack-ui/core/switch/creator';
import { tva, withStyleContext } from '@gluestack-ui/utils/nativewind-utils';
import { colors } from '@kadao/ui';
import React from 'react';
import { Switch as RNSwitch } from 'react-native';

const UISwitch = createSwitch({ Root: withStyleContext(RNSwitch) });

const switchStyle = tva({ base: 'data-[disabled=true]:opacity-40 web:cursor-pointer' });

/** gluestack Switch in Kadao colours: blue track when on, white thumb. */
const Switch = React.forwardRef<React.ComponentRef<typeof UISwitch>, React.ComponentProps<typeof UISwitch>>(function Switch({ className, ...props }, ref) {
  return (
    <UISwitch
      ref={ref}
      trackColor={{ false: colors.line, true: colors.primary }}
      thumbColor={colors.white}
      ios_backgroundColor={colors.line}
      {...props}
      className={switchStyle({ class: className })}
    />
  );
});

Switch.displayName = 'Switch';
export { Switch };
