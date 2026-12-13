import { colors } from '@kadao/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { Cloud, CloudDrizzle, CloudLightning, CloudRain, CloudSun, Sun, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { GlassCard, Icon, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';

type Weather = { temp: number; code: number; hours: { time: string; temp: number; code: number }[] };

/** WMO weather codes (Open-Meteo) → a label, an icon and a sky from the Kadao palette. */
function sky(code: number): { label: string; Glyph: LucideIcon; colors: [string, string]; light: boolean } {
  if (code === 0) return { label: 'Clear and sunny', Glyph: Sun, colors: [colors.primary, colors.accent], light: true };
  if (code <= 2) return { label: 'Partly cloudy', Glyph: CloudSun, colors: [colors.primary, colors.accent], light: true };
  if (code === 3 || code === 45 || code === 48) return { label: 'Cloudy', Glyph: Cloud, colors: [colors.accent, colors.primarySoft], light: false };
  if (code >= 51 && code <= 57) return { label: 'Light drizzle', Glyph: CloudDrizzle, colors: [colors.muted, colors.accent], light: true };
  if (code >= 95) return { label: 'Thunderstorms', Glyph: CloudLightning, colors: [colors.ink, colors.muted], light: true };
  return { label: 'Rain', Glyph: CloudRain, colors: [colors.ink, colors.primary], light: true };
}

/**
 * Today's weather for the town on a glass panel over a sky gradient. Data from Open-Meteo (free, no key, open data).
 * Hidden when offline or when the service does not answer.
 */
export function WeatherCard({ lat, lng, town }: { lat: number; lng: number; town: string }) {
  const t = useT();
  const [w, setW] = useState<Weather | null>(null);
  useEffect(() => {
    let alive = true;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&current=temperature_2m,weather_code&hourly=temperature_2m,weather_code&forecast_hours=8&timezone=Asia%2FManila`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            current?: { temperature_2m: number; weather_code: number };
            hourly?: { time: string[]; temperature_2m: number[]; weather_code: number[] };
          } | null,
        ) => {
          if (!alive || !d?.current || !d.hourly) return;
          setW({
            temp: Math.round(d.current.temperature_2m),
            code: d.current.weather_code,
            hours: d.hourly.time
              .slice(1, 7)
              .map((t, i) => ({ time: t.slice(11, 16), temp: Math.round(d.hourly!.temperature_2m[i + 1]!), code: d.hourly!.weather_code[i + 1]! })),
          });
        },
      )
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [lat, lng]);
  if (!w) return null;
  const s = sky(w.code);
  const fg = s.light ? 'text-white' : 'text-ink';
  return (
    <LinearGradient colors={s.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 28, overflow: 'hidden' }}>
      <Box className="flex-row items-center gap-4 p-5 pb-3">
        <Icon as={s.Glyph} className={`h-12 w-12 ${fg}`} />
        <Box className="flex-1">
          <Text weight="semibold" className={`text-xs uppercase tracking-widest ${s.light ? 'text-white/80' : 'text-muted'}`}>{t('{town} now', { town })}</Text>
          <Text weight="bold" className={`text-base ${fg}`}>
            {t(s.label)}
          </Text>
        </Box>
        <Text weight="extrabold" className={`text-5xl tracking-tighter ${fg}`}>{`${w.temp}°`}</Text>
      </Box>
      <Box className="px-3 pb-3">
        <GlassCard tone="clear" intensity={25} className="rounded-field">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-1 px-2 py-2">
            {w.hours.map((h) => {
              const hs = sky(h.code);
              return (
                <Box key={h.time} className="w-14 items-center gap-1 py-1">
                  <Text className={`text-[11px] ${s.light ? 'text-white/80' : 'text-muted'}`}>{h.time}</Text>
                  <Icon as={hs.Glyph} size="md" className={fg} />
                  <Text weight="bold" className={`text-sm ${fg}`}>{`${h.temp}°`}</Text>
                </Box>
              );
            })}
          </ScrollView>
        </GlassCard>
      </Box>
    </LinearGradient>
  );
}
