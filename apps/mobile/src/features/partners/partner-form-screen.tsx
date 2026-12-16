import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { checkPartnerForm, PARTNER_FORMS, type PartnerField, type PartnerKind } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { Camera, CircleCheck, Clock3, ImagePlus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { DateCalendarField } from '@/components/date-calendar';
import { Button, Card, Chip, Confetti, ErrorText, Header, Input, Label, Loading, PickedPhoto, Screen, SelectRow, Stepper, Text, TextButton } from '@/components/ui';
import { ProfilePhoto } from '@/features/account/profile-photo';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { PhotoTooBig, pickImage, usePhotoUpload, type PickedImage } from '@/lib/photo-upload';
import { useProfile } from '@/lib/session';
import { manilaToday } from '@/lib/time';

type Mine = NonNullable<FunctionReturnType<typeof api.partners.mine>>;

/** The application for one kind of partner: its status, or the form (packages/core partners.ts). */
export function PartnerFormScreen({ kind }: { kind: PartnerKind }) {
  const t = useT();
  const mine = useQuery(api.partners.mine, {});
  const withdraw = useMutation(api.partners.withdraw);
  const header = <Header title={t(PARTNER_FORMS[kind].title)} />;
  if (!mine) return <Screen header={header}><Loading /></Screen>;
  const { partner, application } = mine.kinds.find((k) => k.kind === kind)!;

  if (partner) {
    return (
      <Screen header={header} footer={<Button title={t('Go to my account')} onPress={() => router.replace('/')} />}>
        <Box className="items-center gap-2 px-8 pt-8">
          <Confetti><CircleCheck size={56} color={colors.success} /></Confetti>
          <Text weight="extrabold" className="text-center text-2xl">{t('You are in!')}</Text>
          <Text className="text-center text-muted">{kind === 'driver' || kind === 'guide' ? t('Switch to your new role in Account.') : t('Manage your place on the Kadao website.')}</Text>
        </Box>
      </Screen>
    );
  }
  if (application?.status === 'submitted') {
    return (
      <Screen header={header}>
        <Box className="items-center gap-2 px-8 pt-8">
          <Box className="h-24 w-24 items-center justify-center rounded-full bg-warning-soft"><Clock3 size={44} color={colors.warning} /></Box>
          <Text weight="extrabold" className="mt-3 text-center text-2xl">{t('We are checking your papers')}</Text>
          <Text className="text-center text-muted">{t('Kadao may call you. You get a notification with the answer.')}</Text>
          <TextButton title={t('Withdraw my application')} tone="danger" onPress={() => Alert.alert(t('Withdraw your application?'), t('Your papers are deleted. You can apply again later.'), [
            { text: t('Keep it'), style: 'cancel' },
            { text: t('Withdraw'), style: 'destructive', onPress: () => void withdraw({ applicationId: application._id }).catch((e: unknown) => Alert.alert(t('Could not withdraw'), errorMessage(e))) },
          ])} />
        </Box>
      </Screen>
    );
  }
  return <Form key={application?._id ?? 'new'} kind={kind} mine={mine} declined={application?.status === 'rejected' ? { note: application.note, values: application.values ?? {} } : null} />;
}

function Form({ kind, mine, declined }: { kind: PartnerKind; mine: Mine; declined: { note: string | null; values: Record<string, string> } | null }) {
  const t = useT();
  const profile = useProfile();
  const form = PARTNER_FORMS[kind];
  const apply = useMutation(api.partners.apply);
  const setPhone = useMutation(api.me.setPhone);
  const upload = usePhotoUpload();
  const [today] = useState(() => manilaToday());
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...Object.fromEntries(form.fields.filter((f) => f.type === 'number').map((f) => [f.key, '4'])), ...declined?.values }));
  const [phone, setPhoneText] = useState(mine.phone ?? '');
  const [papers, setPapers] = useState<Record<string, PickedImage>>({});
  // A paper already sent is not sent again when something else has to be corrected.
  const sent = useRef(new Map<string, Id<'_storage'>>());
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = checkPartnerForm(kind, values, today);
  const missingPapers = form.files.filter((f) => !f.optional && !papers[f.key]);
  const needPhoto = form.needsPhoto === true && !mine.hasPhoto;
  const complete = check.ok && missingPapers.length === 0 && !needPhoto && phone.trim() !== '' && agreed;
  const set = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));

  async function pick(key: string, from: 'camera' | 'library') {
    const image = await pickImage(from);
    if (image) setPapers((p) => ({ ...p, [key]: image }));
  }

  async function submit() {
    setTried(true);
    setError(null);
    if (!complete || busy) return;
    setBusy(true);
    try {
      if (phone.trim() !== mine.phone) await setPhone({ phone });
      const files = [];
      for (const f of form.files) {
        const image = papers[f.key];
        if (!image) continue;
        const fileId = sent.current.get(image.uri) ?? await upload(image, 'partner_paper');
        sent.current.set(image.uri, fileId);
        files.push({ key: f.key, fileId });
      }
      await apply({ kind, values: check.values, files, acceptTerms: true });
    } catch (e) {
      setError(e instanceof PhotoTooBig ? t('Choose a photo under 5 MB.') : errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<Header title={t(form.title)} />}
      footer={
        <Box className="gap-3">
          <ErrorText>{error ?? (tried && !complete ? t('Some answers are missing. See the notes in red.') : null)}</ErrorText>
          <Button title={t('Send application')} loading={busy} onPress={() => void submit()} />
        </Box>
      }>
      <Box className="gap-6 px-6">
        {declined ? (
          <Card className="gap-1 border-danger/30 bg-danger-soft">
            <Text weight="bold" className="text-danger">{t('Your last application was not approved')}</Text>
            {declined.note ? <Text className="text-sm">{declined.note}</Text> : null}
            <Text className="text-xs text-muted">{t('Correct it and send it again. Add the photos of your papers again.')}</Text>
          </Card>
        ) : (
          <Card className="gap-1 bg-primary-soft">
            <Text weight="bold">{t('Have this ready')}</Text>
            <Text className="text-sm">{t(form.need)}</Text>
          </Card>
        )}

        <Box className="gap-3">
          <Text weight="bold" accessibilityRole="header" className="text-lg">{t('About you')}</Text>
          {form.needsPhoto ? (
            <Card className="flex-row items-center gap-4">
              <ProfilePhoto name={profile?.name ?? ''} />
              <Box className="flex-1">
                <Text weight="bold">{t('A clear photo of your face')}</Text>
                <Text className="text-xs text-muted">{t('Visitors recognise you by it.')}</Text>
                {tried && needPhoto ? <Text className="mt-1 text-xs text-danger">{t('Add your photo.')}</Text> : null}
              </Box>
            </Card>
          ) : null}
          <Question label={t('Your mobile number')} problem={tried && !phone.trim() ? t('Kadao calls you on it.') : null}>
            <Input placeholder={t('09XX XXX XXXX')} accessibilityLabel={t('Your mobile number')} keyboardType="phone-pad" autoComplete="tel" maxLength={20} value={phone} onChangeText={setPhoneText} />
          </Question>
        </Box>

        <Box className="gap-4">
          <Text weight="bold" accessibilityRole="header" className="text-lg">{t('Details')}</Text>
          {form.fields.map((f) => (
            <Question key={f.key} label={`${t(f.label)}${f.optional ? ` (${t('optional')})` : ''}`} hide={f.type === 'date'} problem={tried ? check.problems[f.key] ?? null : null}>
              <Answer field={f} value={values[f.key] ?? ''} year={Number(today.slice(0, 4))} onChange={(x) => set(f.key, x)} />
            </Question>
          ))}
        </Box>

        <Box className="gap-4">
          <Box>
            <Text weight="bold" accessibilityRole="header" className="text-lg">{t('Photos of your papers')}</Text>
            <Text className="text-xs text-muted">{t("Only Kadao's admins see them. If you are not approved, they are deleted after 30 days.")}</Text>
          </Box>
          {form.files.map((f) => (
            <Question key={f.key} label={`${t(f.label)}${f.optional ? ` (${t('optional')})` : ''}`} problem={tried && !f.optional && !papers[f.key] ? t('Add a clear photo.') : null}>
              {papers[f.key] ? <PickedPhoto uri={papers[f.key]!.uri} size={140} label={t('Remove photo')} onRemove={() => setPapers(({ [f.key]: _gone, ...rest }) => rest)} /> : (
                <Box className="flex-row gap-2">
                  <Button title={t('Take a photo')} variant="soft" className="flex-1" icon={<Camera size={16} color={colors.primary} />} onPress={() => void pick(f.key, 'camera')} />
                  <Button title={t('Gallery')} variant="outline" className="flex-1" icon={<ImagePlus size={16} color={colors.ink} />} onPress={() => void pick(f.key, 'library')} />
                </Box>
              )}
            </Question>
          ))}
        </Box>

        <Question label="" hide problem={tried && !agreed ? t('Read and agree to send it.') : null}>
          <SelectRow title={t('I agree')} detail={t(form.terms)} selected={agreed} onPress={() => setAgreed((a) => !a)} />
        </Question>
      </Box>
    </Screen>
  );
}

function Question({ label, hide, problem, children }: { label: string; hide?: boolean; problem: string | null; children: React.ReactNode }) {
  return (
    <Box className="gap-2">
      {hide ? null : <Label>{label}</Label>}
      {children}
      {problem ? <Text accessibilityRole="alert" className="text-xs text-danger">{problem}</Text> : null}
    </Box>
  );
}

function Answer({ field: f, value, year, onChange }: { field: PartnerField; value: string; year: number; onChange: (value: string) => void }) {
  const t = useT();
  if (f.type === 'date') return <DateCalendarField label={t(f.label)} date={value} firstDate={manilaToday()} lastDate={`${year + 10}-12-31`} onSelect={onChange} />;
  if (f.type === 'choice') return <Box className="flex-row flex-wrap gap-2">{f.choices!.map((c) => <Chip key={c.value} label={t(c.label)} selected={value === c.value} onPress={() => onChange(c.value)} />)}</Box>;
  if (f.type === 'number') return <Stepper label={t(f.label)} value={Number(value) || f.min!} min={f.min} max={f.max!} onChange={(n) => onChange(String(n))} />;
  return (
    <Input
      placeholder={f.hint ? t(f.hint) : ''}
      accessibilityLabel={t(f.label)}
      multiline={f.type === 'long'}
      keyboardType={f.type === 'pesos' ? 'decimal-pad' : 'default'}
      maxLength={f.type === 'pesos' ? 10 : f.max}
      value={value}
      onChangeText={onChange}
    />
  );
}
