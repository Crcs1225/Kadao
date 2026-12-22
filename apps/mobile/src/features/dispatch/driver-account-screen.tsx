import { api } from '@kadao/backend/api';
import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { Banknote, IdCard, ListChecks } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { MenuGroup, MenuRow, SectionCard, Text } from '@/components/ui';
import { AccountPage } from '@/features/account/account-page';
import { VerificationChecklist } from '@/features/account/verification-checklist';
import { PartnerTrafficCard, TrustedStatusCard } from '@/features/trust/partner-cards';
import { SosScreen } from '@/features/safety/sos-screen';
import { useSession } from '@/lib/auth';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { forgetThisPhone } from '@/lib/push';
import { useProfile } from '@/lib/session';
import { within } from '@/lib/sign-out';

import { useDriverHome } from './driver-runtime';
import { stopDriverTracking } from './driver-tracking';

/** The driver's account: vehicle and papers, how offers work, and signing out (which also goes off duty). */
export function DriverAccountScreen() {
  const t = useT();
  const profile = useProfile();
  const home = useDriverHome();
  const checkOut = useMutation(api.dispatch.checkOut);
  const { signOut } = useSession();

  async function leave() {
    // A signed-out phone cannot answer offers: leave the line first, so the rotation skips this driver
    // instead of timing out on them and using their free skips.
    if (home?.checkedIn) await within(checkOut({}), 15_000);
    await within(stopDriverTracking(), 5_000).catch(() => undefined);
    await forgetThisPhone();
    await signOut();
  }

  return (
    <AccountPage name={profile?.name ?? ''} detail={home ? `${home.driver.plate} · ${home.driver.vehicleDescription}` : null} onSignOut={leave}
      stats={home ? [{ label: t('Your rating'), value: `${home.driver.rating.toFixed(1)} ★` }, { label: t('Your pay today'), value: pesoExact(home.today.feeShare) }] : undefined}>
      {home ? (
        <>
          <MenuGroup title={t('Pay')}>
            <MenuRow Icon={Banknote} tone="success" label={t('Earnings and pay')} onPress={() => router.navigate('/driver/earnings')} />
          </MenuGroup>
          <VerificationChecklist />
          <SectionCard Icon={IdCard} title={t('Your papers')}>
            <Paper label={t("driver's license")} value={home.papers.licenseExpiresOn} />
            <Paper label={t('vehicle OR/CR')} value={home.papers.registrationExpiresOn} />
            <Text className="text-xs text-muted">{t('Show renewed papers to Kadao before they expire to keep getting offers.')}</Text>
          </SectionCard>
          <TrustedStatusCard />
          <PartnerTrafficCard />
          <SectionCard Icon={ListChecks} title={t('Offer rules')}>
            <Text className="text-sm">• {t('{seconds} seconds to accept or decline an offer', { seconds: home.acceptWindowSeconds })}</Text>
            <Text className="text-sm">• {t('Free skips keep your place; after that you move to the back')}</Text>
            <Text className="text-sm">• {t('Tours have their own rotation · after a trip, go online again')}</Text>
          </SectionCard>
        </>
      ) : null}
    </AccountPage>
  );
}

function Paper({ label, value }: { label: string; value: string | null }) {
  const t = useT();
  return (
    <Box className="flex-row justify-between gap-3">
      <Text className="flex-1 text-sm capitalize">{label}</Text>
      <Text weight="semibold" className="text-sm">{value ? t('until {date}', { date: value }) : t('Not on file')}</Text>
    </Box>
  );
}

/** SOS for drivers: the ride under way is named, so Kadao knows which one. */
export function DriverSosScreen() {
  const trip = useDriverHome()?.trip;
  return <SosScreen withRides={false} trip={trip ? { bookingId: trip.bookingId, destination: trip.destinationName } : undefined} />;
}
