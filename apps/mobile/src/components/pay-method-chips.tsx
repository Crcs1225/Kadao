import { View } from 'react-native';

import { Chip, Label } from '@/components/ui';

export type PayMethod = 'gcash' | 'maya' | 'card';
const NAME: Record<PayMethod, string> = { gcash: 'GCash', maya: 'Maya', card: 'Card' };

/** GCash / Maya / Card picker shared by the stay, restaurant and event payments (demo gateway). */
export function PayMethodChips({ value, onChange, label = 'Pay with' }: { value: PayMethod; onChange: (m: PayMethod) => void; label?: string }) {
  return (
    <View className="gap-2">
      <Label>{label}</Label>
      <View className="flex-row flex-wrap gap-2">
        {(Object.keys(NAME) as PayMethod[]).map((m) => <Chip key={m} label={NAME[m]} selected={value === m} onPress={() => onChange(m)} />)}
      </View>
    </View>
  );
}

export const payMethodName = (m: string) => NAME[m as PayMethod] ?? m;
