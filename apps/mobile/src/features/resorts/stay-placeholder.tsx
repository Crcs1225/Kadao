import { stayLook, type StayKind } from '@kadao/core';
import { colors, diagonal, stayGradients } from '@kadao/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { BedDouble, Hotel, House, TreePalm, type LucideIcon } from 'lucide-react-native';
import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const ICON: Record<StayKind, LucideIcon> = { resort: TreePalm, hotel: Hotel, inn: BedDouble, transient: House };

/** Fills its box in place of a missing photo: the kind of stay's icon and colors over two waves. */
export function StayPlaceholder({ stayType, name, iconSize }: { stayType: 'resort' | 'hotel' | 'transient'; name: string; iconSize: number }) {
  const { kind, version } = stayLook(stayType, name);
  const KindIcon = ICON[kind];
  return (
    <LinearGradient colors={stayGradients[kind][version]!} start={diagonal.start} end={diagonal.end}
      style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Path d="M0 74 C 20 64 35 84 55 74 S 85 66 100 76 V100 H0Z" fill={colors.white} fillOpacity={0.14} />
        <Path d="M0 86 C 25 78 45 96 65 86 S 90 80 100 88 V100 H0Z" fill={colors.white} fillOpacity={0.16} />
      </Svg>
      <KindIcon size={iconSize} color={colors.white} strokeWidth={1.6} />
    </LinearGradient>
  );
}
