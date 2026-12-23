import type { ComponentProps } from 'react';

import { FormControl, Input, InputField } from './gluestack';
import { FONT, Text } from './text';

type FieldProps = ComponentProps<typeof InputField> & {
  label: string;
  error?: string;
};

export function LabeledInput({ label, error, editable, ...input }: FieldProps) {
  return (
    <FormControl isInvalid={!!error} isDisabled={editable === false} className="gap-1.5">
      <FormControl.Label>
        <Text weight="semibold" className="text-sm">{label}</Text>
      </FormControl.Label>
      <Input className="border-faint/30 bg-cream shadow-none">
        <InputField accessibilityLabel={label} className="py-3 text-base" {...input} style={[{ fontFamily: FONT.regular }, input.style]} editable={editable} />
      </Input>
      {error ? (
        <FormControl.Error>
          <FormControl.Error.Text accessibilityLiveRegion="polite" className="text-sm text-danger" style={{ fontFamily: FONT.regular }}>{error}</FormControl.Error.Text>
        </FormControl.Error>
      ) : null}
    </FormControl>
  );
}
