import { api } from '@kadao/backend/api';
import { MENU_CATEGORIES, menuItemProblems } from '@kadao/core';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router, useLocalSearchParams } from 'expo-router';
import { Utensils } from 'lucide-react-native';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Button, Chip, ConfirmDialog, Header, InfoNote, Input, Label, LoadingState, Screen, SectionCard } from '@/components/ui';

import { useOwnerAction } from './use-owner-action';

type Item = NonNullable<FunctionReturnType<typeof api.restaurants.mine>>['menu'][number];

export function RestaurantDishScreen() {
  const { id, category } = useLocalSearchParams<{ id?: string; category?: string }>();
  const listing = useQuery(api.restaurants.mine, {});
  const item = listing?.menu.find((dish) => dish._id === id);
  const initialCategory = MENU_CATEGORIES.find((name) => name === category);
  const close = () => router.canGoBack() ? router.back() : router.replace('/restaurant/menu');

  return (
    <Screen className="px-6" header={<Header title={id ? 'Edit dish' : 'Add dish'} onBack={close} />}>
      {listing === undefined ? <LoadingState /> : listing === null ? (
        <InfoNote>Set up your restaurant before adding dishes.</InfoNote>
      ) : id && !item ? (
        <InfoNote tone="warning">This dish is no longer in your menu.</InfoNote>
      ) : <EditDish key={id ?? 'new'} item={item} initialCategory={initialCategory} onClose={close} />}
    </Screen>
  );
}

function EditDish({ item, initialCategory, onClose }: { item?: Item; initialCategory?: string; onClose: () => void }) {
  const save = useMutation(api.restaurants.saveMenuItem);
  const remove = useMutation(api.restaurants.removeMenuItem);
  const { busy, error, run } = useOwnerAction();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [price, setPrice] = useState(item ? (item.price / 100).toFixed(2) : '');
  const [serves, setServes] = useState(item?.serves?.toString() ?? '');
  const [category, setCategory] = useState(item?.category ?? initialCategory ?? MENU_CATEGORIES[0]);
  const [available, setAvailable] = useState(item?.available ?? true);
  const fields = { name, description, category, available, price: Math.round(Number(price) * 100), serves: serves.trim() ? Number(serves) : null };
  const valid = /^\d+(\.\d{1,2})?$/.test(price.trim()) && menuItemProblems(fields).length === 0;

  return (
    <SectionCard Icon={Utensils} title="Dish details">
      <Label>Dish name</Label>
      <Input accessibilityLabel="Dish name" value={name} onChangeText={setName} />
      <Label>Description</Label>
      <Input accessibilityLabel="Description" value={description} onChangeText={setDescription} />
      <Label>Price in pesos</Label>
      <Input accessibilityLabel="Price in pesos" keyboardType="decimal-pad" value={price} onChangeText={setPrice} />
      <Label>Servings (optional)</Label>
      <Input accessibilityLabel="Servings" keyboardType="number-pad" value={serves} onChangeText={setServes} />
      <Label>Category</Label>
      <Box className="flex-row flex-wrap gap-2">
        {MENU_CATEGORIES.map((name) => <Chip key={name} label={name} selected={category === name} onPress={() => setCategory(name)} />)}
      </Box>
      <Label>Availability</Label>
      <Box className="flex-row flex-wrap gap-2">
        <Chip label="Available" selected={available} onPress={() => setAvailable(true)} />
        <Chip label="Unavailable" selected={!available} onPress={() => setAvailable(false)} />
      </Box>
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <Button title="Save dish" loading={busy === 'save'} disabled={busy !== null || !valid} onPress={() => void run('save', async () => {
        await save({ ...fields, itemId: item?._id });
        onClose();
      })} />
      {item ? <Button title="Remove dish" variant="outline" loading={busy === 'remove'} disabled={busy !== null} onPress={() => setConfirmRemove(true)} /> : null}
      {item ? (
        <ConfirmDialog open={confirmRemove} title="Remove this dish?" message={`${item.name} will be removed from your menu.`} confirmLabel="Remove" tone="danger"
          loading={busy === 'remove'} onClose={() => setConfirmRemove(false)}
          onConfirm={() => void run('remove', async () => {
            await remove({ itemId: item._id });
            setConfirmRemove(false);
            onClose();
          })} />
      ) : null}
    </SectionCard>
  );
}
