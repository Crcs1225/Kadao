import type { TripPoint } from '@kadao/core';
import { Text } from '@/components/ui';

export type TripPin = { id: string; title: string; color: string; lat: number; lng: number };

export function TripMapView({ pins }: { pins: TripPin[]; direction?: TripPoint[]; follow?: TripPoint | null }) {
  return <Text className="text-sm text-muted">{pins.map((pin) => pin.title).join(' · ') || 'Waiting for a map location.'}</Text>;
}
