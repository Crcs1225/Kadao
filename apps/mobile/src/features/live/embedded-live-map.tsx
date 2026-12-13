import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { Box } from '@/components/ui/gluestack';
import { WebView } from 'react-native-webview';
import { colors } from '@kadao/ui';

import { BOLINAO_CENTER, LIVE_MAP_STYLE, mapBounds, type LiveMapProps } from './live-map-data';
import { LiveMapStatus } from './live-map-status';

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
      .pin { display: grid; justify-items: center; gap: 2px; }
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
          container: 'map', style: ${JSON.stringify(LIVE_MAP_STYLE).replace(/</g, '\\u003c')},
          center: ${JSON.stringify(BOLINAO_CENTER)}, zoom: 12, maxZoom: 17, cooperativeGestures: true,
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
              element.className = 'pin';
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
            pin.dot.style.backgroundColor = point.color;
            pin.label.textContent = point.label;
            next.set(point.id, pin);
          }
          for (const [id, pin] of markers) if (!next.has(id)) pin.marker.remove();
          markers = next;
          const key = bounds.join(',');
          if (key !== lastBounds) {
            lastBounds = key;
            map.fitBounds(bounds, { padding: { top: 50, bottom: 44, left: 35, right: 35 }, maxZoom: 17, duration: 350 });
          }
        };
      } catch {
        send('failed');
      }
    </script>
  </body>
  </html>` };

const ATTRIBUTION_HOSTS = new Set(['openfreemap.org', 'www.openstreetmap.org', 'www.openmaptiles.org', 'openmaptiles.org', 'maplibre.org']);

export function EmbeddedLiveMap({ points, height = 260 }: LiveMapProps) {
  const webView = useRef<WebView<object>>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    if (status !== 'loading') return;
    const timeout = setTimeout(() => setStatus('failed'), 20_000);
    return () => clearTimeout(timeout);
  }, [status]);

  useEffect(() => {
    if (status !== 'ready') return;
    const data = JSON.stringify({ points, bounds: mapBounds(points) });
    webView.current?.injectJavaScript(`window.updateRideMap(${data}); true;`);
  }, [points, status]);

  return (
    <Box style={{ height }} className="bg-cream" accessibilityLabel={`Live map: ${points.map((point) => point.label).join(', ') || 'Bolinao'}`}>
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
          <LiveMapStatus height={height} message={status === 'failed' ? 'Map background unavailable.' : 'Loading map…'} />
        </Box>
      ) : null}
    </Box>
  );
}
