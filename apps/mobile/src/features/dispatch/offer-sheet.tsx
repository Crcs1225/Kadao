import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useServerClock } from '@kadao/ui/use-server-clock';
import { useConvexConnectionState, useMutation } from 'convex/react';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { CircleDot, Clock, MapPin } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Modal, ScrollView, Vibration } from 'react-native';
import { Box } from '@/components/ui/gluestack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, Button, Card, Label, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { whenLabel } from '@/lib/time';
import { TRIP_LABEL, type TripType } from '@kadao/core';

import { CountdownRing } from './countdown-ring';
import { offerSoundUri } from './offer-sound';

export type Offer = {
  offerId: string;
  createdAt: number;
  expiresAt: number;
  rotation: 'ride' | 'tour' | 'advance';
  /** Booked ahead: passing costs no turn or free skip. */
  advance: boolean;
  charter: { tripType: TripType; pickupAt: number | null } | null;
  kind: 'ride' | 'tour';
  pickup: string;
  destinationName: string;
  fare: number;
  feeShare: number;
  /** Private ride paid online: no cash fare; `feeShare` is the driver's whole pay from Kadao. */
  prepaid?: boolean;
  touristFirstName: string;
};

/** Full-screen offer (draft 09, adapted): one offer at a time, 30 s, destination and fare first. */
export function OfferSheet({
  offer,
  skipsLeft,
  busy,
  error,
  onRespond,
}: {
  offer: Offer;
  skipsLeft: number;
  busy: string | null;
  error: string | null;
  onRespond: (accept: boolean) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { isWebSocketConnected, connectionCount } = useConvexConnectionState();
  const serverTime = useMutation(api.dispatch.serverTime);
  const sample = useCallback(() => serverTime({}), [serverTime]);
  const [foreground, setForeground] = useState({ active: AppState.currentState !== 'background', activation: 0 });
  const now = useServerClock(sample, foreground.active && isWebSocketConnected, connectionCount, foreground.activation);
  const remaining = now === null ? null : Math.max(0, offer.expiresAt - now);
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000);
  const windowMs = offer.expiresAt - offer.createdAt;
  const fraction = remaining !== null && windowMs > 0 ? Math.min(1, remaining / windowMs) : 0;
  const playable = seconds !== null && seconds > 0;
  const player = useAudioPlayer(null);
  const { isLoaded } = useAudioPlayerStatus(player);
  const vibrated = useRef(false);
  const played = useRef(false);

  useEffect(() => {
    // Passing a numeric module ID to expo-audio can fail in Asset.fromModule on Android.
    const uri = offerSoundUri(() => Image.resolveAssetSource(require('../../../assets/audio/offer-alert.wav')));
    if (!uri) return;
    try {
      player.replace(uri);
    } catch {
      // Keep the visual alert and vibration if the native player cannot load the sound.
    }
  }, [player]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const active = state === 'active';
      setForeground((previous) =>
        previous.active === active ? previous : { active, activation: previous.activation + 1 },
      );
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!playable) return;
    if (!vibrated.current) {
      Vibration.vibrate([0, 400, 200, 400]);
      vibrated.current = true;
    }
    if (!isLoaded || played.current) return;
    let cancelled = false;
    void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' })
      .then(() => {
        if (cancelled) return;
        player.play();
        played.current = true;
      })
      .catch(() => {
        // Vibration and the visual offer still appear if audio playback is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [isLoaded, playable, player]);

  return (
    <Modal visible animationType="slide" statusBarTranslucent onRequestClose={() => {}}>
      <ScrollView className="flex-1 bg-cream" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 24) }}>
        <Box className="items-center">
          <Badge label={offer.kind === 'tour' ? t('Tour · tour rotation') : t('Ride offer')} />
          <Text weight="extrabold" className="mt-3 text-2xl tracking-tight">
            {t('New booking for you')}
          </Text>
          <Box className="mt-6">
            {seconds === null ? (
              <Text className="text-sm text-muted">{isWebSocketConnected ? t('Syncing offer timer…') : t('Reconnecting…')}</Text>
            ) : (
              <CountdownRing seconds={seconds} fraction={fraction} />
            )}
          </Box>
        </Box>

        <Card className="mt-8 gap-4">
          {offer.charter?.pickupAt ? (
            <Box className="flex-row items-start gap-3">
              <Clock size={18} color={colors.primary} />
              <Box className="flex-1">
                <Label>{t('Pickup time')} · {t(TRIP_LABEL[offer.charter.tripType])}</Label>
                <Text weight="bold" className="text-lg">
                  {whenLabel(offer.charter.pickupAt)}
                </Text>
              </Box>
            </Box>
          ) : null}
          <Box className="flex-row items-start gap-3">
            <CircleDot size={18} color={colors.primary} />
            <Box className="flex-1">
              <Label>{t('Pickup · {name}', { name: offer.touristFirstName })}</Label>
              <Text weight="bold" className="text-lg">
                {offer.pickup}
              </Text>
            </Box>
          </Box>
          <Box className="flex-row items-start gap-3">
            <MapPin size={18} color={colors.danger} />
            <Box className="flex-1">
              <Label>{t('Destination')}</Label>
              <Text weight="bold" className="text-lg">
                {offer.destinationName}
              </Text>
            </Box>
          </Box>
          <Box className="flex-row justify-between rounded-2xl bg-cream p-4">
            <Box>
              <Label>{offer.prepaid ? t('Your pay (from Kadao)') : t('Cash fare')}</Label>
              <Text weight="extrabold" className="text-2xl text-primary">
                {offer.prepaid ? pesoExact(offer.feeShare) : pesoExact(offer.fare)}
              </Text>
            </Box>
            {offer.prepaid ? null : (
              <Box className="items-end">
                <Label>{t('+ Fee share')}</Label>
                <Text weight="extrabold" className="text-2xl text-success">
                  {pesoExact(offer.feeShare)}
                </Text>
              </Box>
            )}
          </Box>
        </Card>

        <Box className="flex-1" />
        {error ? (
          <Text accessibilityRole="alert" className="mt-4 rounded-2xl bg-danger-soft p-3 text-sm text-danger">{error}</Text>
        ) : seconds === 0 ? (
          <Text accessibilityRole="alert" className="mt-4 text-center text-sm text-danger">{t('This offer has expired.')}</Text>
        ) : null}
        <Text className="mb-3 mt-4 text-center text-sm text-muted">
          {offer.advance ? t('Declining a booked ride does not cost you a turn or a free skip.') : skipsLeft === 1 ? t('Declining keeps your turn (1 free skip left today).') : skipsLeft > 0 ? t('Declining keeps your turn ({n} free skips left today).', { n: skipsLeft }) : t('No free skips left: declining moves you to the end of the turn order.')}
        </Text>
        <Box className="flex-row gap-3">
          <Button title={t('Decline')} variant="outline" className="min-h-16 flex-1 px-2" loading={busy === 'decline'} disabled={busy !== null || !playable} onPress={() => void onRespond(false)} />
          <Button title={t('Accept')} className="min-h-16 flex-1 px-2" loading={busy === 'accept'} disabled={busy !== null || !playable} onPress={() => void onRespond(true)} />
        </Box>
      </ScrollView>
    </Modal>
  );
}
