import React from 'react';
import { View, type ViewProps } from 'react-native';
import { boxStyle } from './styles';

import type { VariantProps } from '@gluestack-ui/utils/nativewind-utils';

type IBoxProps = ViewProps & VariantProps<typeof boxStyle> & { className?: string };

const Box = React.forwardRef<React.ComponentRef<typeof View>, IBoxProps>(function Box({ className, ...props }, ref) {
  return <View ref={ref} className={boxStyle({ class: className })} {...props} />;
});

Box.displayName = 'Box';
export { Box };
