import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { Download, Share2 } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform } from 'react-native';
import { captureRef, releaseCapture } from 'react-native-view-shot';

import { Button, Header, Icon, InfoNote, KadaoLogo, LoadingState, Screen, Text } from '@/components/ui';
import { Box } from '@/components/ui/gluestack';
import { pesoExact } from '@/lib/format';
import { pickupTimeLabel } from '@/lib/time';

export type ReceiptSource = FunctionArgs<typeof api.receipts.get>;
type Action = 'save' | 'share';

export function BookingReceiptScreen({ source }: { source: ReceiptSource | null }) {
  const data = useQuery(api.receipts.get, source ?? 'skip');
  const receipt = useRef<ComponentRef<typeof Box>>(null);
  const exporting = useRef(false);
  const [laidOut, setLaidOut] = useState(false);
  const [logoReady, setLogoReady] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const web = Platform.OS === 'web';
  const ready = laidOut && logoReady;

  async function exportPng(next: Action) {
    const view = receipt.current;
    if (!view || !data || exporting.current) return;
    exporting.current = true;
    setAction(next);
    setMessage(null);
    let uri: string | undefined;
    try {
      if (next === 'share' && !(await Sharing.isAvailableAsync())) {
        setMessage({ text: 'Sharing is unavailable on this device. You can still save the PNG.', error: true });
        return;
      }
      if (next === 'save' && (Platform.OS === 'ios' || (Platform.OS === 'android' && Number(Platform.Version) < 29))) {
        const permission = await MediaLibrary.requestPermissionsAsync(true);
        if (!permission.granted) {
          setMessage({ text: 'Allow Kadao to save photos in Settings, or use Share PNG.', error: true });
          return;
        }
      }
      const fileName = `Kadao-receipt-${data.reference}`.replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 100);
      uri = await captureRef(view, { format: 'png', result: web ? 'data-uri' : 'tmpfile', fileName });
      if (!uri) throw new Error('Receipt capture returned no image');
      if (web) {
        const link = document.createElement('a');
        link.href = uri;
        link.download = `${fileName}.png`;
        link.click();
      } else if (next === 'share') {
        await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share Kadao receipt' });
      } else {
        await MediaLibrary.Asset.create(uri);
        setMessage({ text: 'Receipt saved to your photos.' });
      }
    } catch {
      setMessage({ text: 'Couldn’t export the receipt. Please try again.', error: true });
    } finally {
      // A share target may read the temp file after the share sheet closes.
      if (uri && !web && next === 'save') releaseCapture(uri);
      exporting.current = false;
      setAction(null);
    }
  }

  return (
    <Screen header={<Header title="Receipt" />}>
      {source && data === undefined ? <LoadingState label="Loading receipt…" /> : !data ? (
        <Box className="px-6"><InfoNote>This transaction has no available receipt.</InfoNote></Box>
      ) : (
        <Box className="gap-4 px-6 pb-5">
          <Box className="overflow-hidden rounded-card-lg border border-line bg-white">
            <Box ref={receipt} collapsable={false} onLayout={() => setLaidOut(true)} className="gap-4 bg-white p-5">
              <KadaoLogo size={36} onImageReady={() => setLogoReady(true)} />
              <Box className="gap-1">
                {data.reference.startsWith('DEMO-') ? (
                  <Text weight="bold" className="text-sm text-muted">Demo payment</Text>
                ) : null}
                <Text weight="extrabold" className="text-2xl">{data.title}</Text>
                {data.recordedAt === null ? null : <Text className="text-sm text-muted">{pickupTimeLabel(data.recordedAt)}</Text>}
              </Box>
              <Box className="gap-1 rounded-xl bg-primary-soft p-4">
                <Text weight="bold" className="text-sm">{data.amountLabel}</Text>
                <Text weight="extrabold" className="text-3xl">{pesoExact(data.amount)}</Text>
              </Box>
              <Box className="gap-2">
                <Box className="gap-1 border-b border-line pb-3">
                  <Text className="text-sm text-muted">{data.referenceLabel ?? 'Payment reference number'}</Text>
                  <Text selectable weight="bold" className="text-sm">{data.reference}</Text>
                </Box>
                {data.lines.map(({ label, value }, index) => (
                  <ReceiptLine key={`${label}-${index}`} label={label} value={typeof value === 'number' ? pesoExact(value) : value} />
                ))}
              </Box>
              {data.note ? (
                <Box className="border-t border-line pt-3">
                  <Text className="text-xs leading-5 text-muted">{data.note}</Text>
                </Box>
              ) : null}
            </Box>
          </Box>
          {message ? <InfoNote tone={message.error ? 'error' : 'info'}>{message.text}</InfoNote> : null}
          <Button title={web ? 'Download PNG' : 'Save PNG'} icon={<Icon as={Download} size="md" className="text-white" />}
            disabled={!ready || action !== null} loading={action === 'save'} onPress={() => void exportPng('save')} />
          {!web ? <Button title="Share PNG" variant="outline" icon={<Icon as={Share2} size="md" className="text-primary" />}
            disabled={!ready || action !== null} loading={action === 'share'} onPress={() => void exportPng('share')} /> : null}
        </Box>
      )}
    </Screen>
  );
}

function ReceiptLine({ label, value }: { label: string; value: string }) {
  return (
    <Box className="flex-row items-start justify-between gap-3">
      <Text className="flex-1 text-sm text-muted">{label}</Text>
      <Text weight="semibold" className="flex-1 text-right text-sm">{value}</Text>
    </Box>
  );
}
