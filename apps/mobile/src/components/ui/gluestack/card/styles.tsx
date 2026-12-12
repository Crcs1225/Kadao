import { tva, isWeb } from '@gluestack-ui/utils/nativewind-utils';
const baseStyle = isWeb ? 'flex flex-col relative z-0' : '';

export const cardStyle = tva({
  base: `${baseStyle} flex-col bg-white border border-line rounded-card shadow-soft`,
  variants: {
    size: {
      default: 'p-5 gap-4',
      sm: 'p-4 gap-3',
    },
  },
  defaultVariants: {
    size: 'default',
  },
});
