import { router, Stack } from 'expo-router';

import { Button, MessageScreen } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** A kadao:// link to a screen that does not exist (old or mistyped). */
export default function NotFound() {
  const t = useT();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <MessageScreen title={t('Page not found')} actions={<Button title={t('Go to Kadao')} onPress={() => router.replace('/')} />}>
        {t('The link may be old or mistyped.')}
      </MessageScreen>
    </>
  );
}
