import { Box } from '@/components/ui/gluestack';

import { Text } from '@/components/ui';

export function LiveMapStatus({ height = 260, message }: { height?: number; message: string }) {
  return (
    <Box style={{ height }} className="items-center justify-center bg-cream px-6">
      <Text className="text-center text-sm text-muted">{message}</Text>
    </Box>
  );
}
