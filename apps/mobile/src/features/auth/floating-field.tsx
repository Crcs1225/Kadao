import { colors } from '@kadao/ui';
import { Check } from 'lucide-react-native';
import { useEffect, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Platform, TextInput, type TextInputProps } from 'react-native';
import { Box } from '@/components/ui/gluestack';
import Animated, { Easing, FadeInDown, interpolate, interpolateColor, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';

import { FONT, Icon, MotionView } from '@/components/ui';

/**
 * Auth text field: the label (`placeholder`) floats up when the field is focused or filled, the border turns blue on
 * focus and red on error, and a round tick pops in when `valid`.
 */
export function FloatingField({
  placeholder,
  value,
  valid,
  error,
  trailing,
  inputRef,
  onFocus,
  onBlur,
  ...input
}: TextInputProps & { placeholder: string; value: string; valid?: boolean; error?: string | null; trailing?: ReactNode; inputRef?: Ref<ComponentRef<typeof TextInput>> }) {
  const [focused, setFocused] = useState(false);
  const lift = useSharedValue(value ? 1 : 0);
  const ring = useSharedValue(0);
  useEffect(() => {
    lift.value = withTiming(focused || value ? 1 : 0, { duration: 180, easing: Easing.out(Easing.cubic) });
    ring.value = withTiming(focused ? 1 : 0, { duration: 180 });
  }, [focused, value, lift, ring]);

  const labelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(lift.value, [0, 1], [0, -12]) }, { scale: interpolate(lift.value, [0, 1], [1, 0.8]) }],
  }));
  const boxStyle = useAnimatedStyle(() => ({
    borderColor: error ? colors.danger : interpolateColor(ring.value, [0, 1], [colors.line, colors.primary]),
  }));

  return (
    <Box>
      <Animated.View
        style={[
          { height: 60, borderRadius: 20, borderWidth: 1.5, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white },
          boxStyle,
        ]}>
        <Box className="h-full flex-1 justify-center">
          <Animated.Text
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                left: 0,
                fontSize: 16,
                fontFamily: 'PlusJakartaSans_500Medium',
                transformOrigin: 'left center',
                color: focused ? colors.primary : colors.muted,
              },
              labelStyle,
            ]}>
            {placeholder}
          </Animated.Text>
          <TextInput
            {...input}
            ref={inputRef}
            value={value}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            accessibilityLabel={input.accessibilityLabel ?? placeholder}
            selectionColor={colors.primary}
            className={`h-full pt-[18px] text-base text-ink ${Platform.OS === 'web' ? 'outline-none' : ''}`}
            style={{ fontFamily: FONT.regular }}
          />
        </Box>
        {valid && !trailing ? (
          <MotionView entering={ZoomIn.springify().damping(14)} className="h-[22px] w-[22px] items-center justify-center rounded-full bg-primary">
            <Icon as={Check} size="2xs" className="text-white" />
          </MotionView>
        ) : null}
        {trailing}
      </Animated.View>
      {error ? (
        <Animated.Text
          entering={FadeInDown.duration(180)}
          style={{ fontSize: 13, marginTop: 6, marginLeft: 4, color: colors.danger, fontFamily: 'PlusJakartaSans_500Medium' }}>
          {error}
        </Animated.Text>
      ) : null}
    </Box>
  );
}
