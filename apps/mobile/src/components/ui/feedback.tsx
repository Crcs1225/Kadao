import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';


import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';

import { Button } from './controls';
import { Box,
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
  info: { Icon: Info, className: 'text-on-accent' },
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
    <Box className="gap-4" accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: count }).map((_, i) => (
        <Box key={i} className="flex-row gap-4 rounded-card border border-line bg-white p-5">
          {variant === 'media' ? <Skeleton className="h-20 w-20 rounded-input" /> : null}
          <Box className="flex-1 gap-2.5">
            <Skeleton className="h-4 w-3/5 rounded-full" />
            <Skeleton className="h-3 w-full rounded-full" />
            <Skeleton className="h-3 w-4/5 rounded-full" />
          </Box>
        </Box>
      ))}
    </Box>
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
  stackActions = false,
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
  stackActions?: boolean;
}) {
  const t = useT();
  return (
    <AlertDialog isOpen={open} onClose={onClose}>
      <AlertDialogBackdrop />
      <AlertDialogContent>
        {icon ? (
          <Box className={cn('h-14 w-14 items-center justify-center rounded-full', tone === 'danger' ? 'bg-danger-soft' : 'bg-primary-soft')}>{icon}</Box>
        ) : null}
        <Text weight="extrabold" className="text-xl">
          {title}
        </Text>
        {message ? <Text className="text-sm leading-5 text-muted">{message}</Text> : null}
        <AlertDialogFooter className={stackActions ? 'flex-col-reverse items-stretch gap-2' : undefined}>
          <Button title={t('Cancel')} variant="secondary" className={stackActions ? undefined : 'flex-1'} onPress={onClose} />
          <Button title={confirmLabel} variant={tone === 'danger' ? 'danger' : 'primary'}
            className={stackActions ? undefined : 'flex-1'} loading={loading} onPress={onConfirm} />
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Small banner at the top of the screen (gluestack Toast): `notify.success('Saved')`. */
export function useNotify() {
  const toast = useToast();
  const { width } = useWindowDimensions();
  const show = (action: 'success' | 'error' | 'info', title: string, description?: string) => {
    const { Icon, className: iconClass } = TONE_ICON[action];
    toast.show({
      placement: 'top',
      duration: 2500,
      render: ({ id }) => (
        <Toast nativeID={`toast-${id}`} action={action} style={{ width: Math.min(width - 32, 440) }}>
          <GIcon as={Icon} size="lg" className={iconClass} />
          <Box className="flex-1">
            <ToastTitle numberOfLines={2}>{title}</ToastTitle>
            {description ? <ToastDescription numberOfLines={3}>{description}</ToastDescription> : null}
          </Box>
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
