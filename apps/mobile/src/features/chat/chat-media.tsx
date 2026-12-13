import { colors } from '@kadao/ui';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { ExternalLink, Pause, Play } from 'lucide-react-native';
import { Linking } from 'react-native';
import { Pressable, Box } from '@/components/ui/gluestack';

import { Text } from '@/components/ui';

export function VoiceNote({ url }: { url: string }) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  const progress = status.duration > 0 ? Math.min(1, status.currentTime / status.duration) : 0;

  async function toggle() {
    if (status.playing) return player.pause();
    if (status.currentTime >= status.duration && status.duration > 0) await player.seekTo(0);
    player.play();
  }

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause voice note' : 'Play voice note'}
      onPress={() => void toggle()} className="min-w-36 flex-row items-center gap-3 py-2">
      {status.playing ? <Pause size={20} color={colors.primary} /> : <Play size={20} color={colors.primary} />}
      <Box className="flex-1 gap-1">
        <Text weight="bold" className="text-xs">Voice note</Text>
        <Box className="h-1 rounded-full bg-line">
          <Box className="h-full rounded-full bg-primary" style={{ width: `${progress * 100}%` }} />
        </Box>
      </Box>
    </Pressable>
  );
}

export function ChatLinkPreview({ text }: { text: string }) {
  const match = text.match(/https:\/\/[^\s<>]+/i)?.[0]?.replace(/[.,!?;\])]+$/, '');
  if (!match) return null;
  let url: URL;
  try {
    url = new URL(match);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  return (
    <Pressable accessibilityRole="link" className="flex-row items-center gap-2 rounded-lg bg-white px-3 py-2"
      onPress={() => void Linking.openURL(url.href).catch(() => undefined)}>
      <ExternalLink size={15} color={colors.primary} />
      <Text numberOfLines={1} weight="bold" className="flex-1 text-xs text-primary">{url.hostname}</Text>
    </Pressable>
  );
}
