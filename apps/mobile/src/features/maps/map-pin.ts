import type { TripPoint } from '@kadao/core';

export type MapPin = { /** Stable: the pin moves when its position changes. */ id: string; title: string; color: string; symbol?: 'person' | 'pickup' | 'destination' | 'you' | 'place' | 'stay' | 'food'; lat: number; lng: number };

export type LiveMapProps = {
  pins: MapPin[];
  /** Dashed line from the moving person to where they are heading. */
  direction?: TripPoint[];
  /** Keep this point in the middle until the person moves the map. */
  follow?: TripPoint | null;
  /** Re-frame every time a pin moves, so the map zooms in as a driver nears the stop (until the person moves the map). */
  fitAll?: boolean;
  /** Map height in points. */
  height?: number;
  /** Edge to edge, without rounded corners. */
  fill?: boolean;
  /** Pins to choose from: names show only on the selected pin, and one finger moves the map. */
  onPinPress?: (id: string) => void;
  selectedId?: string | null;
};
