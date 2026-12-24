import { api } from '@kadao/backend/api';
import { useConvex } from 'convex/react';
import { Share } from 'react-native';

/** "Download my data": the person's own details and records as text, sent where they choose. */
export function useShareMyData() {
  const convex = useConvex();
  return async () => {
    const data = await convex.query(api.me.exportData, {});
    await Share.share({ title: 'My Kadao data', message: JSON.stringify(data, null, 2) });
  };
}
