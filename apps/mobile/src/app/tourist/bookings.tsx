import { Redirect } from 'expo-router';

/** Every booking is in the Trips tab since 2026-12-15; older links still open here. */
export default function Route() {
  return <Redirect href="/tourist/trips" />;
}
