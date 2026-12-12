import { router } from 'expo-router';
import { ReceiptText } from 'lucide-react-native';

import { Button, Icon } from '@/components/ui';

import type { ReceiptSource } from './booking-receipt-screen';

export function ReceiptButton({ kind, transactionId }: ReceiptSource) {
  return (
    <Button title="View receipt" variant="outline" icon={<Icon as={ReceiptText} size="md" className="text-primary" />}
      onPress={() => router.push({ pathname: '/tourist/transaction-receipt', params: { kind, transactionId } })} />
  );
}
