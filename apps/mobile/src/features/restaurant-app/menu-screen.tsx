import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Plus, Utensils } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Button, Chip, Icon, InfoNote, LargeTitleScreen, LoadingState, SectionCard, Text } from '@/components/ui';
import { Pressable } from '@/components/ui/gluestack';
import { pesoExact } from '@/lib/format';

export function RestaurantMenuScreen() {
  const listing = useQuery(api.restaurants.mine, {});
  const [category, setCategory] = useState('');
  const items = listing?.menu.filter((item) => !category || item.category === category) ?? [];
  const categories = [...new Set(listing?.menu.map((item) => item.category))];

  return (
    <View className="flex-1 bg-cream">
      <LargeTitleScreen title="Menu" subtitle={listing?.restaurant.name}>
        <View className="gap-4 px-6 pt-2">
          {listing === undefined ? <LoadingState /> : listing === null ? (
            <InfoNote>Set up your restaurant in the web console from Account before adding dishes.</InfoNote>
          ) : (
            <>
              {categories.length ? (
                <View className="flex-row flex-wrap gap-2">
                  <Chip label="All dishes" selected={!category} onPress={() => setCategory('')} />
                  {categories.map((name) => <Chip key={name} label={name} selected={category === name} onPress={() => setCategory(name)} />)}
                </View>
              ) : null}
              {items.length === 0 ? <InfoNote>{category ? 'No dishes in this category.' : 'Add a dish to start building your menu.'}</InfoNote> : null}
              {items.map((item) => (
                <SectionCard key={item._id} title={item.name} right={<Badge label={item.available ? 'Available' : 'Unavailable'} tone={item.available ? 'success' : 'neutral'} />}>
                  <View className="flex-row items-start gap-3">
                    {item.photoUrl ? (
                      <View className="items-center justify-center overflow-hidden rounded-input bg-primary-soft" style={{ width: 76, height: 76 }}>
                        <Icon as={Utensils} size="xl" className="text-primary" />
                        <Image source={item.photoUrl} contentFit="cover" style={StyleSheet.absoluteFill} />
                      </View>
                    ) : null}
                    <View className="min-w-0 flex-1 gap-1">
                      <Text weight="bold">{pesoExact(item.price)}</Text>
                      <Text className="text-sm text-muted">{item.category}{item.serves ? ' · Serves ' + item.serves : ''}</Text>
                      {item.description ? <Text className="text-sm">{item.description}</Text> : null}
                    </View>
                  </View>
                  <Button title="Edit dish" accessibilityLabel={'Edit ' + item.name} variant="outline" onPress={() => router.push({ pathname: '/restaurant/dish', params: { id: item._id } })} />
                </SectionCard>
              ))}
            </>
          )}
        </View>
      </LargeTitleScreen>
      {listing ? (
        <View className="items-end bg-cream px-6 pb-4 pt-2">
          <Pressable accessibilityRole="button" accessibilityLabel="Add dish"
            onPress={() => router.push({ pathname: '/restaurant/dish', params: category ? { category } : {} })}
            className="min-h-14 flex-row items-center justify-center gap-2 bg-primary px-5 shadow-cta data-[active=true]:opacity-80"
            style={{ borderRadius: 28 }}>
            <Icon as={Plus} size="lg" className="text-white" />
            <Text weight="bold" className="text-sm text-white">Add dish</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
