import { api } from '@kadao/backend/api';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { convex } from './convex';
import { within } from './sign-out';

/**
 * Phone alerts (decided 2026-12-08): every Kadao notice for the signed-in person (driver assigned,
 * driver arrived, booked ride offers, refunds) also arrives as a phone notification. Needs a
 * development or store build linked to an EAS project (extra.eas.projectId); Expo Go cannot.
 */

if (Platform.OS !== 'web') {
  // Show alerts while the app is open too (the in-app list updates as well).
  Notifications.setNotificationHandler({
    handleNotification: async ({ request }) => {
      // A ride offer opens and rings by itself in an open app (DriverRuntime): no second alert.
      const show = typeof request.content.data?.offerId !== 'string';
      return { shouldPlaySound: show, shouldSetBadge: false, shouldShowBanner: show, shouldShowList: show };
    },
  });
}

let registeredToken: string | null = null;

async function pushToken(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) return null;
  // Android 13+ asks for permission only once a channel exists.
  if (Platform.OS === 'android') {
    // eslint-disable-next-line import/namespace -- exported through a re-export the lint resolver misses
    await Notifications.setNotificationChannelAsync('default', { name: 'Ride updates', importance: Notifications.AndroidImportance.HIGH });
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

/** Before signing out: this phone stops getting the person's alerts. Without signal it is sent later, also once signed out. */
export async function forgetThisPhone() {
  const token = registeredToken;
  registeredToken = null;
  if (token) await within(convex.mutation(api.push.unregister, { token }), 5_000).catch(() => undefined);
}

/** Registers this phone for alerts once signed in, and opens the ride when an alert is tapped. */
export function PushSetup() {
  const { isAuthenticated } = useConvexAuth();
  const profile = useQuery(api.me.profile, isAuthenticated ? {} : 'skip');
  const register = useMutation(api.push.register);
  const role = profile?.activeRole;
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !profile) return;
    let cancelled = false;
    void pushToken()
      .then(async (token) => {
        if (!token || cancelled) return;
        await register({ token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
        registeredToken = token;
      })
      .catch(() => undefined); // alerts are a convenience: the in-app list still has every notice
    return () => { cancelled = true; };
    // Once per signed-in profile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, profile?._id]);

  useEffect(() => {
    if (Platform.OS === 'web' || !isAuthenticated || !role) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const { data } = response.notification.request.content;
      const id = response.notification.request.identifier;
      if (handled.current === id) return;
      handled.current = id;
      if (data?.staffQueue === 'sos' || data?.staffQueue === 'reports') {
        if (role === 'admin' || role === 'super_admin') {
          router.navigate({ pathname: '/admin/reviews', params: { queue: data.staffQueue } });
        }
        return;
      }
      if (typeof data?.chatKind === 'string' && typeof data.chatId === 'string') {
        router.push({ pathname: '/chat/[kind]/[id]', params: { kind: data.chatKind, id: data.chatId } });
        return;
      }
      if (data?.partnerForm === 'driver' || data?.partnerForm === 'guide') {
        router.push({ pathname: '/partner/[kind]', params: { kind: data.partnerForm } });
        return;
      }
      if (typeof data?.rideRequest === 'string') {
        if (role === 'tourist') router.push('/tourist/book-ride');
        return;
      }
      const bookingId = data?.bookingId;
      if (typeof bookingId !== 'string') return;
      if (role === 'driver') router.navigate('/driver');
      else if (role === 'guide') router.navigate('/guide');
      else router.push({ pathname: '/tourist/booking/[bookingId]', params: { bookingId } });
    };
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [isAuthenticated, role]);

  return null;
}
