import { Compass, MapPin, WifiOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { EmptyState, Header, InfoNote, LoadingState, Screen, SectionCard, Text } from '@/components/ui';
import { shortDateTime } from '@/lib/format';
import { readOfflineGuide } from '@/lib/offline-guide';

export function OfflineGuideScreen() {
  const [guide, setGuide] = useState<Awaited<ReturnType<typeof readOfflineGuide>>>();
  useEffect(() => {
    let mounted = true;
    void readOfflineGuide().then((snapshot) => { if (mounted) setGuide(snapshot); });
    return () => { mounted = false; };
  }, []);

  return (
    <Screen header={<Header title="Offline guide" />} className="gap-4 px-6">
      {guide === undefined ? <LoadingState /> : guide === null ? (
        <EmptyState inset={false} Icon={WifiOff} title="No guide saved yet" body="Open the traveller Home screen while connected to download places and tours for offline use." />
      ) : (
        <>
          <InfoNote>{guide.town.charAt(0).toUpperCase() + guide.town.slice(1)} saved {shortDateTime(guide.savedAt)}. Connect to check current details or book.</InfoNote>
          {guide.places.length ? (
            <SectionCard Icon={MapPin} title="Places">
              {guide.places.map((place) => (
                <Box key={place.slug} className="gap-1 border-b border-line pb-3">
                  <Text weight="bold">{place.name}</Text>
                  {place.description ? <Text className="text-sm text-muted">{place.description}</Text> : null}
                  {place.hours ? <Text className="text-xs text-muted">{place.hours}</Text> : null}
                </Box>
              ))}
            </SectionCard>
          ) : null}
          {guide.tours.length ? (
            <SectionCard Icon={Compass} title="Tours">
              {guide.tours.map((tour) => (
                <Box key={tour.id} className="gap-1 border-b border-line pb-3">
                  <Text weight="bold">{tour.name}</Text>
                  <Text className="text-sm text-muted">{tour.hours} hours. {tour.stops.join(', ')}</Text>
                </Box>
              ))}
            </SectionCard>
          ) : null}
        </>
      )}
    </Screen>
  );
}
