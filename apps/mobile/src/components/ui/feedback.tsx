import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { cn } from '@/lib/cn';

import { Button } from './controls';
import {
  Alert,
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogContent,
  AlertDialogFooter,
  AlertText,
  Icon as GIcon,
  Skeleton,
  Toast,
  ToastDescription,
  ToastTitle,
  useToast,
} from './gluestack';
import { Text } from './text';

type Tone = 'info' | 'success' | 'warning' | 'error';
const TONE_ICON = {
  info: { Icon: Info, className: 'text-primary' },
  success: { Icon: CheckCircle2, className: 'text-success' },
  warning: { Icon: AlertTriangle, className: 'text-warning' },
  error: { Icon: XCircle, className: 'text-danger' },
} as const;

/** Short explanation box at the top of a screen or under a form (gluestack Alert). */
export function InfoNote({ children, tone = 'info', className }: { children: ReactNode; tone?: Tone; className?: string }) {
  const { Icon, className: iconClass } = TONE_ICON[tone];
  return (
    <Alert action={tone} className={className}>
      <GIcon as={Icon} size="md" className={cn('mt-0.5', iconClass)} />
      <AlertText>{children}</AlertText>
    </Alert>
  );
}

/** Placeholder cards while a list loads (gluestack Skeleton). `variant="media"` adds a photo square. */
export function ListSkeleton({ count = 3, variant = 'card' }: { count?: number; variant?: 'card' | 'media' }) {
  return (
    <View className="gap-4" accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} className="flex-row gap-4 rounded-card border border-line bg-white p-5">
          {variant === 'media' ? <Skeleton className="h-20 w-20 rounded-input" /> : null}
          <View className="flex-1 gap-2.5">
            <Skeleton className="h-4 w-3/5 rounded-full" />
            <Skeleton className="h-3 w-full rounded-full" />
            <Skeleton className="h-3 w-4/5 rounded-full" />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Confirmation pop-up for actions that are hard to undo (gluestack AlertDialog). */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  tone = 'primary',
  loading,
  onConfirm,
  onClose,
  icon,
}: {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  icon?: ReactNode;
}) {
  return (
    <AlertDialog isOpen={open} onClose={onClose}>
      <AlertDialogBackdrop />
      <AlertDialogContent>
        {icon ? (
          <View className={cn('h-14 w-14 items-center justify-center rounded-full', tone === 'danger' ? 'bg-danger-soft' : 'bg-primary-soft')}>{icon}</View>
        ) : null}
        <Text weight="extrabold" className="text-xl">
          {title}
        </Text>
        {message ? <Text className="text-sm leading-5 text-muted">{message}</Text> : null}
        <AlertDialogFooter>
          <Button title="Cancel" variant="secondary" className="flex-1" onPress={onClose} />
          <Button title={confirmLabel} variant={tone === 'danger' ? 'danger' : 'primary'} className="flex-1" loading={loading} onPress={onConfirm} />
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Small banner at the top of the screen (gluestack Toast): `notify.success('Saved')`. */
export function useNotify() {
  const toast = useToast();
  const show = (action: 'success' | 'error' | 'info', title: string, description?: string) => {
    const { Icon, className: iconClass } = TONE_ICON[action];
    toast.show({
      placement: 'top',
      duration: 2500,
      render: ({ id }) => (
        <Toast nativeID={`toast-${id}`} action={action}>
          <GIcon as={Icon} size="lg" className={iconClass} />
          <View className="flex-1">
            <ToastTitle>{title}</ToastTitle>
            {description ? <ToastDescription>{description}</ToastDescription> : null}
          </View>
        </Toast>
      ),
    });
  };
  return {
    success: (title: string, description?: string) => show('success', title, description),
    error: (title: string, description?: string) => show('error', title, description),
    info: (title: string, description?: string) => show('info', title, description),
  };
}
