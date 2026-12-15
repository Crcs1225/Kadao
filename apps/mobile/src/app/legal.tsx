import * as WebBrowser from 'expo-web-browser';
import { Cookie, FileText, Mail, ShieldCheck, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { Linking } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Header, InfoNote, MenuGroup, MenuRow, Screen } from '@/components/ui';

const policies = [
  { path: '/terms', label: 'Terms and conditions', icon: FileText },
  { path: '/privacy', label: 'Privacy policy', icon: ShieldCheck },
  { path: '/refunds', label: 'Refunds and cancellations', icon: Wallet },
  { path: '/cookies', label: 'Cookies and storage', icon: Cookie },
  { path: '/contact', label: 'Contact us', icon: Mail },
] as const;

export default function Route() {
  const [error, setError] = useState<string | null>(null);
  const site = (process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://kadao.app').replace(/\/$/, '');
  return (
    <Screen header={<Header title="Legal" />}>
      <Box className="gap-4 px-6">
        <MenuGroup title="Kadao policies">
          {policies.map(({ path, label, icon }) => (
            <MenuRow key={path} Icon={icon} label={label} onPress={() => {
              setError(null);
              void WebBrowser.openBrowserAsync(site + path).catch(() => setError('Could not open the policy. Check your connection and try again.'));
            }} />
          ))}
        </MenuGroup>
        <MenuGroup title="Contact">
          <MenuRow Icon={Mail} label="support@kadao.app" onPress={() => {
            setError(null);
            void Linking.openURL('mailto:support@kadao.app').catch(() => setError('No email app found. Write to support@kadao.app.'));
          }} />
        </MenuGroup>
        <InfoNote>Booking chats close 24 hours after the booking ends. Chat messages, photos and voice notes are deleted after 90 days.</InfoNote>
        {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      </Box>
    </Screen>
  );
}
