import { api } from '@kadao/backend/api';
import { useBotCheck as useSharedBotCheck, type BotCheckWidget } from '@kadao/ui/use-bot-check';
import type { FunctionArgs } from 'convex/server';
import { useMemo } from 'react';
import { Linking, Platform } from 'react-native';
import { WebView } from 'react-native-webview';

import { Box } from '@/components/ui/gluestack';
import { useLanguage, useT } from '@/lib/i18n';
import { WEB_ORIGIN } from '@/lib/web';

const REFS = { config: api.botCheck.config, verify: api.botCheck.verify };
export const useBotCheck = (purpose: FunctionArgs<typeof api.botCheck.verify>['purpose']) => useSharedBotCheck(REFS, purpose);

/** Only letters, digits, "-" and "_" reach the page. */
const safe = (text: string) => text.replace(/[^\w-]/g, '');

const page = (siteKey: string, purpose: string, lang: 'en' | 'fil') => `<!doctype html>
<html lang="${lang}"><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html, body { margin: 0; background: transparent; overflow: hidden; }</style>
</head><body>
<div id="check"></div>
<script>
  const send = (token) => window.ReactNativeWebView.postMessage(JSON.stringify({ token }));
  window.start = () => turnstile.render('#check', {
    sitekey: '${siteKey}', action: '${purpose}', size: 'flexible', theme: 'light', language: '${lang === 'fil' ? 'tl' : 'en'}',
    callback: send, 'expired-callback': () => send(null), 'error-callback': () => send(null),
  });
</script>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=start" async></script>
</body></html>`;

/** Cloudflare Turnstile in a small web view (it has no native version). Nothing while the check is off. */
export function BotCheck({ siteKey, purpose, round, onToken }: BotCheckWidget) {
  const t = useT();
  const { lang } = useLanguage();
  // Cloudflare checks that the page belongs to Kadao's site.
  const source = useMemo(() => (siteKey ? { html: page(safe(siteKey), safe(purpose), lang), baseUrl: WEB_ORIGIN } : null), [siteKey, purpose, lang]);
  if (!source || Platform.OS === 'web') return null;
  return (
    <Box className="h-[70px] w-full overflow-hidden" accessibilityLabel={t('Check that you are a person')}>
      <WebView<object>
        // A used answer needs a new check.
        key={round}
        source={source}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        originWhitelist={['*']}
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        scrollEnabled={false}
        onMessage={({ nativeEvent }) => {
          try {
            const { token } = JSON.parse(nativeEvent.data) as { token?: unknown };
            onToken(typeof token === 'string' ? token : null);
          } catch { /* not from the check */ }
        }}
        onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
          if (isTopFrame === false || url.startsWith('about:') || url === `${WEB_ORIGIN}/` || url === WEB_ORIGIN) return true;
          if (url.startsWith('https://challenges.cloudflare.com/')) return true;
          // Cloudflare's own links (privacy, terms) open outside.
          if (url.startsWith('https://')) void Linking.openURL(url).catch(() => undefined);
          return false;
        }}
      />
    </Box>
  );
}
