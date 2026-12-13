import { useRef, useState } from 'react';

import { ConfirmDialog } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';

type MoneyPrompt = {
  title: string;
  message: string;
  confirmLabel: string;
};

export function useMoneyConfirmation() {
  const t = useT();
  const [prompt, setPrompt] = useState<MoneyPrompt | null>(null);
  const pending = useRef<(() => void) | null>(null);

  function close() {
    const action = pending.current;
    pending.current = null;
    setPrompt(null);
    return action;
  }

  function confirm(details: MoneyPrompt, onConfirm: () => void) {
    if (pending.current) return;
    pending.current = onConfirm;
    setPrompt(details);
  }

  function checkout({ amount, credit, recipient, demo }: {
    amount: number;
    credit: number;
    recipient: string;
    demo: boolean;
  }, onConfirm: () => void) {
    const lines = [recipient];
    if (credit > 0) lines.push(t('Kadao credit used: {amount}', { amount: pesoExact(credit) }));
    if (amount > 0) lines.push(t('Amount to pay: {amount}', { amount: pesoExact(amount) }));
    if (demo) lines.push(t('Demo only. No real money moves.'));
    confirm({
      title: t('Confirm payment'),
      message: lines.join('\n'),
      confirmLabel: t(credit > 0 && amount === 0 ? 'Use credit' : 'Confirm payment'),
    }, onConfirm);
  }

  return {
    confirm, checkout,
    dialog: prompt ? (
      <ConfirmDialog open stackActions title={prompt.title} message={prompt.message} confirmLabel={prompt.confirmLabel}
        onClose={() => { close(); }} onConfirm={() => close()?.()} />
    ) : null,
  };
}
