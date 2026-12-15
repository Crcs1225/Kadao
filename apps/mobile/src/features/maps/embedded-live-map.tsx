import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { Box, Pressable } from '@/components/ui/gluestack';
import { WebView } from 'react-native-webview';
import { colors } from '@kadao/ui';

import { Text } from '@/components/ui';
import { useT } from '@/lib/i18n';

import { LiveMapStatus } from './live-map-status';
import { BOLINAO, CARD_SPACE, frameBounds, MAP_PADDING, MAP_STYLE, MAX_ZOOM } from './map-frame';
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
      .choice { cursor: pointer; }
      .choice .label { display: none; }
      .choice.selected { z-index: 2; }
      .choice.selected .label { display: block; }
      .choice .dot { display: grid; place-items: center; width: 34px; height: 34px; box-shadow: 0 1px 4px rgb(0 0 0 / 30%); }
      .choice .dot::before, .choice .dot::after { content: none !important; }
      .choice.selected .dot { width: 44px; height: 44px; }
      .choice svg { width: 18px; height: 18px; fill: none; stroke: white; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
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
        // The same Lucide icons as the app (map pin, hotel, utensils).
        const icons = {
          place: '<path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
          stay: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M10 22v-6.6M14 22v-6.6M15 16a5 5 0 0 0-6 0M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01"/>',
          food: '<path d="m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0L15 15Zm0 0 7 7M2.1 21.8l6.4-6.3M19 5l-7 7"/>',
        };
        let markers = new Map();
        let frame = '';
        let center = '';
        let chosen = null;
        const line = (coordinates) => ({
          type: 'FeatureCollection',
          features: coordinates.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }] : [],
        });
        map.once('load', () => {
          map.addSource('direction', { type: 'geojson', data: line([]) });
          map.addLayer({ id: 'direction-line', source: 'direction', type: 'line',
            paint: { 'line-color': '${colors.primary}', 'line-width': 4, 'line-dasharray': [2, 2] } });
          send('ready');
        });
        for (const event of ['dragstart', 'zoomstart']) {
          map.on(event, (change) => { if (change.originalEvent) send('manual'); });
        }
        window.updateRideMap = ({ points, bounds, direction, follow, fitAll, following, choosing, selectedId }) => {
          if (choosing) map.cooperativeGestures.disable();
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
              if (choosing) {
                element.setAttribute('role', 'button');
                element.setAttribute('aria-label', point.title);
                element.addEventListener('click', (event) => { event.stopPropagation(); send('pin:' + point.id); });
                if (icons[point.symbol]) dot.innerHTML = '<svg viewBox="0 0 24 24">' + icons[point.symbol] + '</svg>';
              }
              pin = { marker: new maplibregl.Marker({ element, anchor: 'top', offset: [0, -8] }), dot, label };
              pin.marker.setLngLat([point.lng, point.lat]).addTo(map);
            } else {
              pin.marker.setLngLat([point.lng, point.lat]);
            }
            if (point.symbol) pin.dot.dataset.symbol = point.symbol;
            else delete pin.dot.dataset.symbol;
            pin.dot.style.backgroundColor = point.color;
            pin.label.textContent = point.title;
            const classes = pin.marker.getElement().classList;
            classes.toggle('choice', choosing);
            classes.toggle('selected', point.id === selectedId);
            next.set(point.id, pin);
          }
          for (const [id, pin] of markers) if (!next.has(id)) pin.marker.remove();
          markers = next;
          map.getSource('direction').setData(line(direction));
          if (!following) {
            frame = '';
            center = '';
            return;
          }
          const nextFrame = fitAll ? bounds.map((number) => number.toFixed(5)).join(',') : points.map((point) => point.id).join(',');
          const nextCenter = follow ? follow.join(',') : '';
          if (bounds.length && nextFrame !== frame) {
            frame = nextFrame;
            map.fitBounds(bounds, { padding: ${JSON.stringify(MAP_PADDING)}, maxZoom: ${MAX_ZOOM}, duration: 350 });
          } else if (nextCenter && nextCenter !== center) {
            map.easeTo({ center: follow, duration: 350 });
          }
          center = nextCenter;
          // A chosen pin moves clear of its card.
          const point = selectedId && selectedId !== chosen ? points.find((one) => one.id === selectedId) : null;
          if (point) map.easeTo({ center: [point.lng, point.lat], offset: [0, -${CARD_SPACE / 2}], duration: 350 });
          chosen = selectedId;
        };
      } catch {
        send('failed');
      }
    </script>
  </body>
  </html>` };

const ATTRIBUTION_HOSTS = new Set(['openfreemap.org', 'www.openstreetmap.org', 'www.openmaptiles.org', 'openmaptiles.org', 'maplibre.org']);

/** Expo Go has no MapLibre Native, so render the same tracking data in a web view. */
export function EmbeddedLiveMap({ pins, direction, follow, fitAll = false, height = 256, fill, onPinPress, selectedId = null }: LiveMapProps) {
  const t = useT();
  const webView = useRef<WebView<object>>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [following, setFollowing] = useState(true);
  const choosing = !!onPinPress;

  useEffect(() => {
    if (status !== 'loading') return;
    const timeout = setTimeout(() => setStatus('failed'), 20_000);
    return () => clearTimeout(timeout);
  }, [status]);

  useEffect(() => {
    if (status !== 'ready') return;
    const data = JSON.stringify({
      points: pins, bounds: frameBounds(pins) ?? [],
      direction: direction?.map(({ lng, lat }) => [lng, lat]) ?? [],
      follow: follow ? [follow.lng, follow.lat] : null, fitAll,
      // Choosing from pins: frame again when the results change, wherever the person moved the map.
      following: following || choosing, choosing, selectedId,
    });
    webView.current?.injectJavaScript(`window.updateRideMap(${data}); true;`);
  }, [pins, direction, follow, fitAll, following, choosing, selectedId, status]);

  return (
    <Box style={{ height }} className={fill ? 'bg-cream' : 'overflow-hidden rounded-2xl bg-cream'} accessibilityLabel={t('Map showing {places}', { places: pins.map((pin) => pin.title).join(', ') || 'Bolinao' })}>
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
          if (nativeEvent.data === 'manual') setFollowing(false);
          if (nativeEvent.data.startsWith('pin:')) onPinPress?.(nativeEvent.data.slice(4));
        }}
        onShouldStartLoadWithRequest={({ url }) => {
          if (url === 'about:blank') return true;
          const match = /^https:\/\/([^/]+)(?:\/|$)/.exec(url);
          if (match && ATTRIBUTION_HOSTS.has(match[1]!)) void Linking.openURL(url).catch(() => undefined);
          return false;
        }}
      />
      {status === 'ready' && (follow || fitAll) ? (
        <Pressable accessibilityRole="button" accessibilityState={{ selected: following }}
          className="absolute right-3 top-3 min-h-10 justify-center rounded-full bg-white px-4" onPress={() => setFollowing((value) => !value)}>
          <Text weight="bold" className="text-sm text-ink">{t(following ? 'Following trip' : 'Follow trip')}</Text>
        </Pressable>
      ) : null}
      {status !== 'ready' ? (
        <Box className="absolute inset-0" pointerEvents="none">
          <LiveMapStatus height={height} message={status === 'failed' ? t('Map background unavailable.') : t('Loading map…')} />
        </Box>
      ) : null}
    </Box>
  );
}
