import { checkPassword, type PasswordCheck, type PasswordContext } from '@kadao/core';
import { colors } from '@kadao/ui';
import { Check, Circle, Eye, EyeOff } from 'lucide-react-native';
import { useState, type ComponentRef, type Ref } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { FadeIn, ZoomIn } from 'react-native-reanimated';

import { MotionView, Text } from '@/components/ui';
import { Progress, ProgressFilledTrack } from '@/components/ui/gluestack';
import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';

import { FloatingField } from './floating-field';

/** Password field with a floating label and a show/hide toggle. */
export function PasswordInput({ placeholder = 'Password', value = '', error, inputRef, ...props }: TextInputProps & {
  error?: string | null;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <FloatingField
      placeholder={placeholder}
      value={value}
      error={error}
      inputRef={inputRef}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          hitSlop={12}
          onPress={() => setVisible((v) => !v)}>
          {visible ? <EyeOff size={20} color={colors.muted} /> : <Eye size={20} color={colors.muted} />}
        </Pressable>
      }
      {...props}
    />
  );
}

const BAR_COLORS = ['bg-line', 'bg-danger', 'bg-warning', 'bg-primary', 'bg-success'] as const;
const LABEL_COLORS = ['text-muted', 'text-danger', 'text-warning', 'text-primary', 'text-success'] as const;

/** Live strength meter and rule checklist, updated on every keystroke. */
export function PasswordStrength({ check, confirm, segmented }: {
  check: PasswordCheck;
  confirm?: { value: string; matches: boolean };
  segmented?: boolean;
}) {
  const t = useT();
  return (
    <View className="gap-2" accessibilityLiveRegion="polite">
      <View className="flex-row items-center gap-2">
        {segmented ? (
          <View className="flex-1 flex-row gap-1.5" accessibilityLabel={`Password strength: ${check.label}`}>
            {[1, 2, 3, 4].map((segment) => (
              <View key={segment} className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                {segment <= check.score ? <MotionView entering={FadeIn.duration(180)} className={cn('flex-1', BAR_COLORS[check.score])} /> : null}
              </View>
            ))}
          </View>
        ) : (
          <Progress value={check.score * 25} className="h-1.5 flex-1 bg-line" accessibilityLabel={`Password strength: ${check.label}`}>
            <ProgressFilledTrack className={BAR_COLORS[check.score]} />
          </Progress>
        )}
        <MotionView key={check.label} entering={FadeIn.duration(160)}>
          <Text weight="bold" className={cn('min-w-14 text-right text-xs', LABEL_COLORS[check.score])}>{check.label}</Text>
        </MotionView>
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
        {ok ? <MotionView entering={ZoomIn.duration(180)}><Check size={14} color={colors.success} /></MotionView> : <Circle size={14} color={optional ? colors.faint : colors.muted} />}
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
  return {
    password,
    setPassword,
    confirm,
    setConfirm,
    check,
    matches,
    ready: check.acceptable && matches && confirm.length > 0,
  };
}
