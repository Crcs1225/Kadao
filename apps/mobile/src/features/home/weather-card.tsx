import { clockLabel } from '@kadao/core';
import { ChevronDown, ChevronUp, Cloud, CloudDrizzle, CloudLightning, CloudMoon, CloudOff, CloudRain, CloudSun, Droplet, Moon, RotateCw, Sun, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { Icon, Text } from '@/components/ui';
import { Box, Pressable } from '@/components/ui/gluestack';
import { useOnline } from '@/features/offline/outbox';
import { useT } from '@/lib/i18n';
import { keep, readKept } from '@/lib/kept';
import { manilaToday } from '@/lib/time';

import { daysFrom, OLD_MS, readWeather, skyLabel, stillUseful, weatherUrl, type Weather } from './weather';

const WAIT_MS = 10_000;
const FRESH_MS = 30 * 60_000;
const RETRY_MS = [3_000, 10_000, 30_000, 60_000];

const clock = (ms: number) => clockLabel(new Date(ms + 8 * 3_600_000).toISOString().slice(11, 16));

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekday = (date: string) => WEEKDAYS[new Date(date).getUTCDay()]!;

function glyph(code: number, day: boolean): LucideIcon {
  switch (skyLabel(code, day)) {
    case 'Clear and sunny': return Sun;
    case 'Clear night': return Moon;
    case 'Partly cloudy': return day ? CloudSun : CloudMoon;
    case 'Cloudy': return Cloud;
    case 'Light drizzle': return CloudDrizzle;
    case 'Thunderstorms': return CloudLightning;
    default: return CloudRain;
  }
}

/** The town's weather: the last one this phone saved at once, then a new one, tried again until it arrives. */
function useWeather(town: string, lat: number, lng: number) {
  const online = useOnline();
  const [weather, setWeather] = useState<Weather | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const latest = useRef(0);
  const again = useCallback(() => { setFailed(false); setRound((n) => n + 1); }, []);

  useEffect(() => {
    let alive = true;
    void readKept<Weather>(`weather.${town}`).then((w) => {
      const kept = stillUseful(w, Date.now());
      if (alive && kept) setWeather((now) => now ?? kept);
    });
    return () => { alive = false; };
  }, [town]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop: AbortController | undefined;
    const load = async (tries: number) => {
      stop = new AbortController();
      const limit = setTimeout(() => stop?.abort(), WAIT_MS);
      const next = await fetch(weatherUrl(lat, lng), { signal: stop.signal })
        .then(async (r) => (r.ok ? readWeather(await r.json(), Date.now()) : null))
        .catch(() => null);
      clearTimeout(limit);
      if (!alive) return;
      setFailed(!next);
      if (next) {
        latest.current = next.at;
        setWeather(next);
        void keep(`weather.${town}`, next).catch(() => undefined);
      }
      const wait = next ? FRESH_MS : RETRY_MS[tries];
      if (wait) timer = setTimeout(() => void load(next ? 0 : tries + 1), wait);
    };
    if (Date.now() - latest.current >= FRESH_MS) void load(0);
    else timer = setTimeout(() => void load(0), FRESH_MS - (Date.now() - latest.current));
    return () => { alive = false; clearTimeout(timer); stop?.abort(); };
  }, [town, lat, lng, online, round]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - latest.current >= FRESH_MS) again();
    });
    return () => sub.remove();
  }, [again]);

  return { weather, failed, again };
}

/** The town's weather in one line under the search; a tap opens the week, day by day. It never disappears without a word. */
export function WeatherCard({ lat, lng, town }: { lat: number; lng: number; town: string }) {
  const t = useT();
  const { weather, failed, again } = useWeather(town, lat, lng);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  if (!weather) {
    return (
      <Pressable accessibilityRole="button" disabled={!failed} onPress={again}
        className="min-h-12 flex-row items-center gap-3 rounded-field bg-primary-soft px-4 py-2 data-[active=true]:opacity-75">
        <Icon as={failed ? CloudOff : CloudSun} className="h-6 w-6 text-primary" />
        <Text className="min-w-0 flex-1 text-sm text-ink">{failed ? t('The weather did not load. Tap to try again.') : t('Getting the weather…')}</Text>
        {failed ? <Icon as={RotateCw} size="sm" className="text-primary" /> : null}
      </Pressable>
    );
  }

  const label = t(skyLabel(weather.code, weather.day));
  const old = now - weather.at >= OLD_MS;
  const today = manilaToday(now);
  const days = daysFrom(weather, today);
  return (
    <Box className="rounded-field bg-primary-soft">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)}
        accessibilityLabel={`${town}, ${label}, ${weather.temp}°${old ? `, ${t('Weather at {time}', { time: clock(weather.at) })}` : ''}`}
        className="min-h-12 flex-row items-center gap-3 px-4 py-2 data-[active=true]:opacity-75">
        <Icon as={glyph(weather.code, weather.day)} className="h-6 w-6 text-primary" />
        <Box className="min-w-0 flex-1">
          <Text weight="bold" numberOfLines={1} className="text-sm">{label}</Text>
          <Text numberOfLines={1} className="text-xs text-muted">{old ? t('Weather at {time}', { time: clock(weather.at) }) : t('{town} now', { town })}</Text>
        </Box>
        <Text weight="extrabold" className="text-2xl">{`${weather.temp}°`}</Text>
        <Icon as={open ? ChevronUp : ChevronDown} size="sm" className="text-primary" />
      </Pressable>
      {open && days.length ? (
        <Box className="flex-row px-2 pb-3">
          {days.map((d) => {
            // "Ngayong araw" is too wide for a seventh of the screen.
            const name = d.date === today ? t('Today').replace('Ngayong araw', 'Ngayon') : t(weekday(d.date));
            return (
              <Box key={d.date} accessible className="min-w-0 flex-1 items-center gap-1 py-1"
                accessibilityLabel={`${name}, ${t(skyLabel(d.code, true))}, ${t('high {high}°, low {low}°, {rain}% chance of rain', { high: d.high, low: d.low, rain: d.rain })}`}>
                <Text weight={d.date === today ? 'bold' : 'regular'} numberOfLines={1} className="text-[11px] text-ink">{name}</Text>
                <Icon as={glyph(d.code, true)} size="md" className="text-primary" />
                <Text weight="bold" className="text-sm">{`${d.high}°`}</Text>
                <Text className="text-xs text-muted">{`${d.low}°`}</Text>
                <Box className="flex-row items-center">
                  <Icon as={Droplet} size="2xs" className="text-primary" />
                  <Text className="text-[11px] text-muted">{`${d.rain}%`}</Text>
                </Box>
              </Box>
            );
          })}
        </Box>
      ) : null}
    </Box>
  );
}
