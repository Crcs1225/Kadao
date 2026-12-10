import { checkPassword, type PasswordCheck, type PasswordContext } from '@kadao/core';
import { colors } from '@kadao/ui';
import { Check, Circle, Eye, EyeOff, KeyRound } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View, type TextInputProps } from 'react-native';

import { Input, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';

/** Password input with a show/hide toggle. */
export function PasswordInput(props: TextInputProps) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  return (
    <Input
      icon={<KeyRound size={18} color={colors.faint} />}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? t('Hide password') : t('Show password')}
          onPress={() => setVisible((v) => !v)}
          className="-mr-3 h-11 w-11 items-center justify-center">
          {visible ? <EyeOff size={18} color={colors.muted} /> : <Eye size={18} color={colors.muted} />}
        </Pressable>
      }
      {...props}
    />
  );
}

const BAR_COLORS = ['bg-line', 'bg-danger', 'bg-warning', 'bg-primary', 'bg-success'] as const;
const LABEL_COLORS = ['text-muted', 'text-danger', 'text-warning', 'text-primary', 'text-success'] as const;

/** Live strength meter and rule checklist, updated on every keystroke. */
export function PasswordStrength({ check, confirm }: { check: PasswordCheck; confirm?: { value: string; matches: boolean } }) {
  const t = useT();
  return (
    <View className="gap-2" accessibilityLiveRegion="polite">
      <View className="flex-row items-center gap-2">
        <View className="flex-1 flex-row gap-1">
          {[1, 2, 3, 4].map((step) => (
            <View key={step} className={cn('h-1.5 flex-1 rounded-full', check.score >= step ? BAR_COLORS[check.score] : 'bg-line')} />
          ))}
        </View>
        <Text weight="bold" className={cn('w-20 text-right text-xs', LABEL_COLORS[check.score])}>
          {t(check.label)}
        </Text>
      </View>
      {check.rules.map((rule) => (
        <Rule key={rule.id} ok={rule.ok} label={t(rule.label)} optional={!rule.required} />
      ))}
      {confirm && confirm.value.length > 0 ? <Rule ok={confirm.matches} label={t('Both passwords match')} /> : null}
    </View>
  );
}

function Rule({ ok, label, optional }: { ok: boolean; label: string; optional?: boolean }) {
  return (
    <View className="flex-row items-start gap-2">
      <View className="h-5 w-4 items-center justify-center">
        {ok ? <Check size={14} color={colors.success} /> : <Circle size={14} color={optional ? colors.faint : colors.muted} />}
      </View>
      <Text className={cn('flex-1 text-xs leading-5', ok ? 'text-success' : optional ? 'text-faint' : 'text-muted')}>{label}</Text>
    </View>
  );
}

/** Rules for a new password plus the confirmation field. */
export function useNewPassword(context: PasswordContext) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const check = checkPassword(password, context);
  const matches = password === confirm;
  return { password, setPassword, confirm, setConfirm, check, matches, ready: check.acceptable && matches && confirm.length > 0 };
}
