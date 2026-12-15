import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import { BookOpen } from 'lucide-react-native';

import { SectionHeader, Text } from '@/components/ui';
import { DirectoryCard } from '@/components/ui/directory-card';
import { Box } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';
import { useTenant } from '@/lib/session';
import { openWebPage } from '@/lib/web';

/** The newest blog posts, read on the website. Nothing until one is published. */
export function Stories() {
  const t = useT();
  const { tenantSlug } = useTenant();
  const posts = useQuery(api.blog.latest, { tenantSlug });
  if (!posts?.length) return null;
  return (
    <Box className="mt-8">
      <SectionHeader title={t('Stories and tips')} action={t('See all')} onAction={() => void openWebPage('/blog')} />
      <Box className="gap-3 px-6">
        {posts.map((p) => (
          <DirectoryCard key={p.slug} photo={p.coverUrl} FallbackIcon={BookOpen} hint={t('Opens the story on the website')} onPress={() => void openWebPage(`/blog/${p.slug}`)}>
            <Text weight="bold" numberOfLines={2}>{p.title}</Text>
            <Text className="text-xs text-muted" numberOfLines={2}>{p.excerpt}</Text>
          </DirectoryCard>
        ))}
      </Box>
    </Box>
  );
}
