import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import {
  Activity, Building2, Car, Check, Fish, Footprints, Landmark, Leaf, Mountain, Music2,
  Palette, PartyPopper, Sailboat, Shuffle, Store, Users, Utensils, Waves, Wind, type LucideIcon,
} from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, Box } from '@/components/ui/gluestack';
import { ZoomIn } from 'react-native-reanimated';

import { Button, enterStep, MotionView, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { cn } from '@/lib/cn';

import { AuthLayout, FormError } from './auth-hero';

type Interest = FunctionArgs<typeof api.me.saveTravelInterests>['interests'][number];
const TOPICS: { id: Interest; title: string; icon: LucideIcon; tint: string }[] = [
  { id: 'beach', title: 'Beaches', icon: Waves, tint: colors.primarySoft },
  { id: 'falls', title: 'Waterfalls', icon: Wind, tint: colors.primarySoft },
  { id: 'landmark', title: 'Landmarks', icon: Landmark, tint: colors.pink },
  { id: 'cave', title: 'Caves', icon: Mountain, tint: colors.accent },
  { id: 'town', title: 'Town sights', icon: Building2, tint: colors.cream },
  { id: 'festivals', title: 'Festivals', icon: PartyPopper, tint: colors.pink },
  { id: 'food', title: 'Food trips', icon: Utensils, tint: colors.cream },
  { id: 'markets', title: 'Markets', icon: Store, tint: colors.primarySoft },
  { id: 'museums', title: 'Museums', icon: Landmark, tint: colors.accent },
  { id: 'heritage', title: 'Heritage sites', icon: Building2, tint: colors.pink },
  { id: 'hiking', title: 'Hiking', icon: Footprints, tint: colors.cream },
  { id: 'island_hopping', title: 'Island hopping', icon: Sailboat, tint: colors.primarySoft },
  { id: 'snorkeling', title: 'Snorkeling', icon: Fish, tint: colors.accent },
  { id: 'surfing', title: 'Surfing', icon: Activity, tint: colors.primarySoft },
  { id: 'wildlife', title: 'Wildlife', icon: Leaf, tint: colors.cream },
  { id: 'road_trips', title: 'Road trips', icon: Car, tint: colors.pink },
  { id: 'nightlife', title: 'Nightlife', icon: Music2, tint: colors.accent },
  { id: 'wellness', title: 'Wellness', icon: Leaf, tint: colors.primarySoft },
  { id: 'family', title: 'Family trips', icon: Users, tint: colors.pink },
  { id: 'arts', title: 'Arts & crafts', icon: Palette, tint: colors.accent },
];
const PICK_GOAL = 3;

export function InterestPicker({ initial, onSaved, onBack, onboarding = false }: {
  initial: Interest[];
  onSaved: () => void;
  onBack: () => void;
  onboarding?: boolean;
}) {
  const [selected, setSelected] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const save = useMutation(api.me.saveTravelInterests);

  async function submit(interests: Interest[]) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await save({ interests });
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function surprise() {
    const available = TOPICS.map(({ id }) => id);
    const picks = Array.from({ length: PICK_GOAL }, () =>
      available.splice(Math.floor(Math.random() * available.length), 1)[0]!,
    );
    setSelected(picks);
  }

  return (
    <AuthLayout signIn eyebrow={onboarding ? 'Step 2 of 3' : undefined} title="Pick your interests"
      subtitle={onboarding ? 'Pick at least three things you’d like to explore in the Philippines.' : 'Choose what you’d like to explore in the Philippines.'}
      footer={
        <Box className="gap-2">
          <FormError message={error} />
          <Button title={onboarding ? 'Continue' : 'Save interests'} loading={busy}
            disabled={busy || (onboarding && selected.length < PICK_GOAL)} onPress={() => void submit(selected)} />
          <Box className="flex-row gap-3">
            <Button title="Back" variant="ghost" className="flex-1" disabled={busy} onPress={onBack} />
            {onboarding ? <Button title="Skip for now" variant="ghost" className="flex-1" disabled={busy} onPress={() => void submit([])} /> : null}
          </Box>
        </Box>
      }>
      <Box className="gap-4">
        <Box className="flex-row items-center justify-between gap-3">
          <Text weight="bold" accessibilityLiveRegion="polite" className="text-sm text-muted">
            {onboarding && selected.length < PICK_GOAL ? `${selected.length} of ${PICK_GOAL} selected` : `${selected.length} selected`}
          </Text>
          <Pressable accessibilityRole="button" disabled={busy} onPress={surprise} className="min-h-11 flex-row items-center gap-2">
            <Shuffle size={16} color={colors.primary} />
            <Text weight="bold" className="text-sm text-primary">Surprise me</Text>
          </Pressable>
        </Box>
        <Box className="flex-row flex-wrap gap-3">
          {TOPICS.map(({ id, title, icon: Icon, tint }, index) => {
            const chosen = selected.includes(id);
            return (
              <MotionView key={id} entering={enterStep(index)} className="grow basis-[46%]">
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: chosen, disabled: busy }}
                  disabled={busy}
                  onPress={() => setSelected((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id])}
                  className={cn('min-h-[58px] flex-row items-center gap-2 rounded-card-lg border px-3 py-2.5', chosen ? 'border-primary' : 'border-line bg-white')}
                  style={({ pressed }) => ({ backgroundColor: chosen ? tint : colors.white, opacity: pressed ? 0.75 : 1 })}>
                  <Icon size={22} color={colors.onAccent} />
                  <Text weight="bold" className="flex-1 text-sm">{title}</Text>
                  {chosen ? (
                    <MotionView entering={ZoomIn.duration(180)} className="h-5 w-5 items-center justify-center rounded-full bg-primary">
                      <Check size={13} color={colors.white} strokeWidth={3} />
                    </MotionView>
                  ) : null}
                </Pressable>
              </MotionView>
            );
          })}
        </Box>
      </Box>
    </AuthLayout>
  );
}
