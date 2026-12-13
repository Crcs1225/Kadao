import { createFormControl } from '@gluestack-ui/core/form-control/creator';
import { Text, View } from 'react-native';

export const FormControl = createFormControl({
  Root: View,
  Label: View,
  LabelText: Text,
  LabelAstrick: Text,
  Helper: View,
  HelperText: Text,
  Error: View,
  ErrorText: Text,
  ErrorIcon: View,
});
