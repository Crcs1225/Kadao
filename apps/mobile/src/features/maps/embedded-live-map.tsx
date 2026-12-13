import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { Box } from '@/components/ui/gluestack';
import { WebView } from 'react-native-webview';
import { colors } from '@kadao/ui';

import { useT } from '@/lib/i18n';

import { LiveMapStatus } from './live-map-status';
import { BOLINAO, frameBounds, MAP_STYLE, MAX_ZOOM } from './map-frame';
import type { LiveMapProps } from './map-pin';

// Expo Go cannot register MapLibre Native. Keep the browser renderer pinned to the
// version used by the web app and verify the CDN assets before the page runs them.
const CDN = 'https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist';
const SOURCE = { html: `<!doctype html>
  <html lang="en">
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'unsafe-inline' https://cdn.jsdelivr.net; worker-src blob:; connect-src https:; img-src data: blob: https:">
    <link rel="stylesheet" href="${CDN}/maplibre-gl.css" crossorigin="anonymous"
      integrity="sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK">
    <style>
      html, body, #map { width: 100%; height: 100%; margin: 0; background: ${colors.cream}; }
      .pin.customer { z-index: 1; }
      .pin { display: grid; justify-items: center; gap: 2px; }
      .dot[data-symbol] { position: relative; width: 32px; height: 32px; }
      .dot[data-symbol]::before, .dot[data-symbol]::after { content: ""; position: absolute; left: 50%; transform: translateX(-50%); }
      .dot[data-symbol="person"]::before { top: 5px; width: 7px; height: 7px; border-radius: 50%; background: white; }
      .dot[data-symbol="person"]::after { bottom: 5px; width: 15px; height: 8px; border-radius: 8px 8px 3px 3px; background: white; }
      .dot[data-symbol="pickup"]::before { top: 5px; width: 11px; height: 11px; border: 2px solid white; border-radius: 50% 50% 50% 0; transform: translateX(-50%) rotate(-45deg); }
      .dot[data-symbol="destination"]::before { top: 5px; left: 8px; width: 2px; height: 17px; background: white; }
      .dot[data-symbol="destination"]::after { top: 5px; left: 15px; width: 12px; height: 9px; background: white; clip-path: polygon(0 0, 100% 0, 78% 50%, 100% 100%, 0 100%); }
      .dot[data-symbol="you"]::before { top: 5px; width: 7px; height: 7px; border-radius: 50%; background: white; }
      .dot[data-symbol="you"]::after { bottom: 5px; width: 15px; height: 8px; border-radius: 8px 8px 3px 3px; background: white; }
      .dot { width: 16px; height: 16px; border: 2px solid white; border-radius: 50%; box-sizing: border-box; }
      .label { background: white; color: ${colors.ink}; padding: 1px 6px; border-radius: 12px; font: 600 11px system-ui; }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script src="${CDN}/maplibre-gl.js" crossorigin="anonymous"
      integrity="sha384-nXMl9YiLoSG5KBPTFgvxVuIqQQcqIvo0bFrvoEaGJC6r7IibIzF1S36Zbf/sKBtL"></script>
    <script>
      const send = (message) => window.ReactNativeWebView.postMessage(message);
      try {
        const map = new maplibregl.Map({
          container: 'map', style: ${JSON.stringify(MAP_STYLE).replace(/</g, '\\u003c')},
          center: ${JSON.stringify(BOLINAO)}, zoom: 12, maxZoom: ${MAX_ZOOM}, cooperativeGestures: true,
          attributionControl: { compact: true },
        });
        let markers = new Map();
        let lastBounds = '';
        map.once('load', () => send('ready'));
        window.updateRideMap = ({ points, bounds }) => {
          const next = new Map();
          for (const point of points) {
            let pin = markers.get(point.id);
            if (!pin) {
              const element = document.createElement('div');
              element.className = point.symbol === 'you' ? 'pin customer' : 'pin';
              const dot = document.createElement('span');
              dot.className = 'dot';
              const label = document.createElement('span');
              label.className = 'label';
              element.append(dot, label);
              pin = { marker: new maplibregl.Marker({ element, anchor: 'top', offset: [0, -8] }), dot, label };
              pin.marker.setLngLat([point.lng, point.lat]).addTo(map);
            } else {
              pin.marker.setLngLat([point.lng, point.lat]);
            }
            if (point.symbol) pin.dot.dataset.symbol = point.symbol;
            else delete pin.dot.dataset.symbol;
            pin.dot.style.backgroundColor = point.color;
            pin.label.textContent = point.title;
            next.set(point.id, pin);
          }
          for (const [id, pin] of markers) if (!next.has(id)) pin.marker.remove();
          markers = next;
          const key = bounds.join(',');
          if (bounds.length && key !== lastBounds) {
            lastBounds = key;
            map.fitBounds(bounds, { padding: { top: 50, bottom: 44, left: 35, right: 35 }, maxZoom: ${MAX_ZOOM}, duration: 350 });
          }
        };
      } catch {
        send('failed');
      }
    </script>
  </body>
  </html>` };

const ATTRIBUTION_HOSTS = new Set(['openfreemap.org', 'www.openstreetmap.org', 'www.openmaptiles.org', 'openmaptiles.org', 'maplibre.org']);

/** Expo Go has no MapLibre Native: the same open map in a web view (pins and framing; no route line). */
export function EmbeddedLiveMap({ pins, height = 256 }: LiveMapProps) {
  const t = useT();
  const webView = useRef<WebView<object>>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    if (status !== 'loading') return;
    const timeout = setTimeout(() => setStatus('failed'), 20_000);
    return () => clearTimeout(timeout);
  }, [status]);

  useEffect(() => {
    if (status !== 'ready') return;
    const data = JSON.stringify({ points: pins, bounds: frameBounds(pins) ?? [] });
    webView.current?.injectJavaScript(`window.updateRideMap(${data}); true;`);
  }, [pins, status]);

  return (
    <Box style={{ height }} className="overflow-hidden rounded-2xl bg-cream" accessibilityLabel={t('Map showing {places}', { places: pins.map((pin) => pin.title).join(', ') || 'Bolinao' })}>
      <WebView<object>
        ref={webView}
        source={SOURCE}
        style={{ flex: 1 }}
        originWhitelist={['*']}
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        scrollEnabled={false}
        onError={() => setStatus('failed')}
        onMessage={({ nativeEvent }) => {
          if (nativeEvent.data === 'ready') setStatus('ready');
          if (nativeEvent.data === 'failed') setStatus('failed');
        }}
        onShouldStartLoadWithRequest={({ url }) => {
          if (url === 'about:blank') return true;
          const match = /^https:\/\/([^/]+)(?:\/|$)/.exec(url);
          if (match && ATTRIBUTION_HOSTS.has(match[1]!)) void Linking.openURL(url).catch(() => undefined);
          return false;
        }}
      />
      {status !== 'ready' ? (
        <Box className="absolute inset-0" pointerEvents="none">
          <LiveMapStatus height={height} message={status === 'failed' ? t('Map background unavailable.') : t('Loading map…')} />
        </Box>
      ) : null}
    </Box>
  );
}
