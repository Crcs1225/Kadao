import { colors } from '@kadao/ui';
import { Check, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { FadeInDown, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';

import { Chip, EmptyState, enterStep, Header, Icon, InfoNote, MotionView, ProgressRing, Screen, Text } from '@/components/ui';
import { Pressable } from '@/components/ui/gluestack';
import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';
import { useTripPlan, type PlanItem } from '@/lib/trip-plan';

type Filter = 'all' | 'todo' | 'done';
const IDEAS = ['Sunset at the beach', 'Visit the lighthouse', 'Swim at the falls', 'Try local seafood', 'Explore a cave', 'Buy pasalubong'];

/**
 * My trip plan (task-list pattern): a ring that fills as places are ticked off, filter chips with counts,
 * quick ideas, and an add field pinned at the bottom. Saved on this phone only.
 */
export function TripPlanScreen() {
  const t = useT();
  const { items, ready, add, toggle, remove } = useTripPlan();
  const [filter, setFilter] = useState<Filter>('all');
  const [draft, setDraft] = useState('');
  const done = items.filter((i) => i.done).length;
  const shown = items
    .filter((i) => (filter === 'all' ? true : filter === 'done' ? i.done : !i.done))
    .sort((a, b) => Number(a.done) - Number(b.done) || b.at - a.at);
  const submit = () => {
    add(draft);
    setDraft('');
  };

  return (
    <Screen
      header={<Header title={t('My trip plan')} />}
      footer={
        <View className="flex-row items-center gap-2">
          <View className="min-h-14 flex-1 justify-center rounded-field border border-line bg-cream px-4">
            <TextInput
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={submit}
              placeholder={t('Add a place or plan…')}
              placeholderTextColor={colors.faint}
              returnKeyType="done"
              maxLength={80}
              accessibilityLabel={t('New plan item')}
              className="font-sans text-base text-ink"
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Add to plan')}
            disabled={!draft.trim()}
            onPress={submit}
            className={cn(
              'h-14 w-14 items-center justify-center rounded-field bg-primary shadow-cta data-[active=true]:scale-90',
              !draft.trim() && 'opacity-40',
            )}>
            <Icon as={Plus} size="xl" className="text-white" />
          </Pressable>
        </View>
      }>
      <View className="gap-5 px-6">
        <MotionView entering={enterStep(0)} className="flex-row items-center gap-5 rounded-card-lg border border-line bg-white p-5 shadow-soft">
          <ProgressRing
            value={items.length ? done / items.length : 0}
            size={84}
            stroke={9}
            color={done === items.length && items.length > 0 ? colors.success : colors.primary}>
            <Text weight="extrabold" className="text-xl">
              {items.length ? `${Math.round((done / items.length) * 100)}%` : '0%'}
            </Text>
          </ProgressRing>
          <View className="flex-1 gap-1">
            <Text weight="extrabold" className="text-lg">
              {items.length === 0 ? t('Plan your days') : done === items.length ? t('All done. Nice trip!') : t('{n} to go', { n: items.length - done })}
            </Text>
            <Text className="text-xs text-muted">{t('{done} of {total} done', { done, total: items.length })}</Text>
          </View>
        </MotionView>

        <View className="flex-row gap-2">
          <Chip label={`${t('All')} ${items.length}`} selected={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label={`${t('To do')} ${items.length - done}`} selected={filter === 'todo'} onPress={() => setFilter('todo')} />
          <Chip label={`${t('Done')} ${done}`} selected={filter === 'done'} onPress={() => setFilter('done')} />
        </View>

        {ready && items.length === 0 ? (
          <>
            <EmptyState title={t('Nothing planned yet')} body={t('Add places you want to see, or tap an idea below.')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
              {IDEAS.map((idea) => (
                <Chip key={idea} label={`+ ${t(idea)}`} onPress={() => add(t(idea))} />
              ))}
            </ScrollView>
          </>
        ) : null}

        {shown.map((item) => (
          <PlanRow key={item.id} item={item} onToggle={() => toggle(item.id)} onRemove={() => remove(item.id)} />
        ))}

        <InfoNote>{t('Your plan is saved on this phone only.')}</InfoNote>
      </View>
    </Screen>
  );
}

function PlanRow({ item, onToggle, onRemove }: { item: PlanItem; onToggle: () => void; onRemove: () => void }) {
  const t = useT();
  return (
    <MotionView entering={FadeInDown.duration(260)} exiting={FadeOut.duration(180)} layout={LinearTransition.springify().damping(18)}>
      <View
        className={cn('flex-row items-center gap-3 rounded-field border bg-white px-4 py-3', item.done ? 'border-line opacity-70' : 'border-line shadow-soft')}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: item.done }}
          accessibilityLabel={item.title}
          onPress={onToggle}
          hitSlop={8}
          className={cn('h-7 w-7 items-center justify-center rounded-full border-2', item.done ? 'border-success bg-success' : 'border-line bg-white')}>
          {item.done ? (
            <MotionView entering={ZoomIn.springify().damping(12)}>
              <Icon as={Check} size="xs" className="text-white" />
            </MotionView>
          ) : null}
        </Pressable>
        <Text weight="semibold" className={cn('flex-1 text-[15px]', item.done && 'text-muted line-through')}>
          {item.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Remove {item}', { item: item.title })}
          onPress={onRemove}
          hitSlop={8}
          className="h-9 w-9 items-center justify-center rounded-full data-[active=true]:bg-danger-soft">
          <Icon as={Trash2} size="sm" className="text-faint" />
        </Pressable>
      </View>
    </MotionView>
  );
}
