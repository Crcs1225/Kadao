import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';

/**
 * Filter chips on one line that slides sideways to the edge of the screen. `edge`: the side padding of the box
 * around it (24 on pages, 0 when the row has no padding around it).
 */
export function ChipRow({ children, edge = 24 }: { children: ReactNode; edge?: number }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0, marginHorizontal: -edge }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: edge || 24, paddingVertical: 4 }}>
      {children}
    </ScrollView>
  );
}
