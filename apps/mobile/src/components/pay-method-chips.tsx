import { View } from 'react-native';

import { OptionRow, Text } from '@/components/ui';

export type PayMethod = 'gcash' | 'maya' | 'card';
const NAME: Record<PayMethod, string> = { gcash: 'GCash', maya: 'Maya', card: 'Card' };
const LOGO: Record<PayMethod, { letter: string; bg: string }> = {
  gcash: { letter: 'G', bg: 'bg-primary' },
  maya: { letter: 'M', bg: 'bg-success' },
  card: { letter: 'C', bg: 'bg-ink' },
};

/** GCash / Maya / Card picker shared by the stay, restaurant and event payments (demo gateway). */
export function PayMethodChips({ value, onChange, label = 'Pay with' }: { value: PayMethod; onChange: (m: PayMethod) => void; label?: string }) {
  return (
    <View className="gap-2">
      <Text weight="bold" className="text-sm">
        {label}
      </Text>
      {(Object.keys(NAME) as PayMethod[]).map((m) => (
        <OptionRow
          key={m}
          title={NAME[m]}
          selected={value === m}
          onPress={() => onChange(m)}
          leading={
            <View className={`h-10 w-10 items-center justify-center rounded-input ${LOGO[m].bg}`}>
              <Text weight="extrabold" className="text-sm text-white">
                {LOGO[m].letter}
              </Text>
            </View>
          }
        />
      ))}
    </View>
  );
}

export const payMethodName = (m: string) => NAME[m as PayMethod] ?? m;
