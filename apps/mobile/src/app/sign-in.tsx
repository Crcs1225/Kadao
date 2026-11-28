import { api } from '@kadao/backend/api';
import { colors, diagonal, gradients } from '@kadao/ui';
import {
  useSignInWithUsernamePassword,
  useSignUpWithUsernamePassword,
  type SignInWithUsernamePasswordResult,
  type SignUpWithUsernamePasswordResult,
} from '@convex-dev/auth/methods/username-password/react';
import { useMutation } from 'convex/react';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { KeyRound, MapPin, User } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';

import { Button, Card, Chip, Input, Label, Screen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';

type Failure =
  | Extract<SignInWithUsernamePasswordResult, { status: 'error' }>['userError']
  | Extract<SignUpWithUsernamePasswordResult, { status: 'error' }>['userError'];

function describe(e: Failure): string {
  switch (e.error) {
    case 'INVALID_CREDENTIALS':
      return 'Wrong username or password.';
    case 'USER_NOT_FOUND':
      return 'No account with that username yet. Tap "Create account".';
    case 'RATE_LIMITED':
      return `Too many attempts. Try again in ${Math.ceil(e.retryAfterMs / 1000)} s.`;
    case 'PASSWORD_TOO_SHORT':
      return `Password must be at least ${e.minimumLength} characters.`;
    case 'PASSWORD_TOO_LONG':
      return `Password must be at most ${e.maximumLength} characters.`;
    case 'PASSWORD_HAS_SURROUNDING_WHITESPACE':
      return 'Password cannot start or end with a space.';
    case 'PASSWORD_TOO_COMMON':
      return 'That password is too common. Choose another.';
    case 'USERNAME_TOO_SHORT':
      return `Username must be at least ${e.minimumLength} characters.`;
    case 'USERNAME_TOO_LONG':
      return `Username must be at most ${e.maximumLength} characters.`;
    case 'USERNAME_HAS_SURROUNDING_WHITESPACE':
      return 'Username cannot start or end with a space.';
    case 'USERNAME_HAS_INVALID_CHARACTERS':
      return 'Username has characters that are not allowed.';
    case 'USERNAME_TAKEN':
      return 'That username is taken.';
    case 'OTHER_ERROR':
      return 'Could not reach the server. Check your connection.';
    default:
      e satisfies never;
      return 'Sign-in failed.';
  }
}

export default function SignIn() {
  const { signIn, pending: signingIn } = useSignInWithUsernamePassword(api.auth);
  const { signUp, pending: signingUp } = useSignUpWithUsernamePassword(api.auth);
  const ensureProfile = useMutation(api.me.ensureProfile);
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(creds = { username: username.trim(), password }, demo = false) {
    setError(null);
    const result: SignInWithUsernamePasswordResult | SignUpWithUsernamePasswordResult =
      mode === 'signUp' && !demo ? await signUp(creds) : await signIn(creds);
    if (result.status !== 'complete') {
      // Demo accounts are provisioned by the backend (seed:demoAccounts), never signed up from the app.
      setError(
        demo && result.userError.error === 'USER_NOT_FOUND'
          ? 'Demo accounts are not set up yet. Run: npx convex run seed:demoAccounts'
          : describe(result.userError),
      );
      return;
    }
    try {
      await ensureProfile({});
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const busy = signingIn || signingUp;

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View className="px-6 pt-10">
          <LinearGradient
            colors={[...gradients.ride]}
            start={diagonal.start}
            end={diagonal.end}
            style={{ width: 56, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
            <MapPin size={28} color={colors.white} />
          </LinearGradient>
          <Text className="mt-6 text-sm text-muted" weight="medium">
            Welcome to Bolinao
          </Text>
          <Text weight="extrabold" className="text-3xl tracking-tight">
            {mode === 'signIn' ? 'Sign in' : 'Create account'}
          </Text>

          <Card className="mt-8 gap-3">
            <Input
              icon={<User size={18} color={colors.faint} />}
              placeholder="Username"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              value={username}
              onChangeText={setUsername}
            />
            <Input
              icon={<KeyRound size={18} color={colors.faint} />}
              placeholder="Password"
              secureTextEntry
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={() => void submit()}
            />
            {error ? <Text className="text-sm text-danger">{error}</Text> : null}
            <Button
              title={mode === 'signIn' ? 'Sign in' : 'Create account'}
              loading={busy}
              disabled={!username.trim() || !password}
              onPress={() => void submit()}
            />
            <Pressable onPress={() => setMode(mode === 'signIn' ? 'signUp' : 'signIn')} className="items-center py-2">
              <Text weight="semibold" className="text-sm text-primary">
                {mode === 'signIn' ? 'New here? Create account' : 'Have an account? Sign in'}
              </Text>
            </Pressable>
          </Card>

          {__DEV__ ? (
            <View className="mt-8">
              <Label>Demo accounts</Label>
              <View className="mt-3 flex-row flex-wrap gap-2">
                {[
                  { username: 'tourist', label: 'Tourist (Marc)' },
                  { username: 'driver01', label: 'Driver 01' },
                  { username: 'driver02', label: 'Driver 02' },
                ].map(({ username, label }) => (
                  <Chip key={username} label={label} onPress={() => void submit({ username, password: 'Bolinao-Demo-2026' }, true)} />
                ))}
              </View>
              <Text className="mt-3 text-xs text-faint">Demo only. Phone number sign-in with SMS code comes before the pilot.</Text>
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
