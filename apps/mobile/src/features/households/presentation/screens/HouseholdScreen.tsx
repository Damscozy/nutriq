import { Stack } from 'expo-router';
import { useState } from 'react';
import { Share, View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { ButtonRow } from '@/components/ui/ButtonRow';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { allergenLabel } from '@/features/foods/domain/usecases/portion';
import { errorMessage } from '@/core/domain/errors';
import { useTheme } from '@/theme';
import type { Household, HouseholdInvite, HouseholdMember } from '@/types/api';

import {
  useCreateHousehold,
  useCreateInvite,
  useHousehold,
  useHouseholdInvites,
  useJoinHousehold,
  useLeaveHousehold,
  useRemoveMember,
  useRevokeInvite,
  useSetMemberRole,
  useUpdateMyMembership,
} from '../queries';
import { ROLE_LABEL } from '../labels';

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  };
  return { error, run };
}

function NoHousehold() {
  const { spacing } = useTheme();
  const create = useCreateHousehold();
  const join = useJoinHousehold();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const { error, run } = useAction();
  return (
    <>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Start a household</Text>
        <Text tone="secondary">
          Link accounts with the people you cook for. Everyone keeps their own profile, plan and targets.
        </Text>
        <TextField label="Household name" autoCapitalize="words" value={name} onChangeText={setName} maxLength={60} />
        <Button
          title="Create household"
          loading={create.isPending}
          disabled={name.trim().length === 0}
          onPress={() => void run(() => create.mutateAsync(name.trim()))}
        />
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="h2">Join with a code</Text>
        <TextField label="Invite code" value={code} onChangeText={setCode} autoCapitalize="characters" autoComplete="off" autoCorrect={false} maxLength={12} />
        <Button
          title="Join household"
          variant="secondary"
          loading={join.isPending}
          disabled={code.replace(/[-\s]/g, '').length !== 10}
          onPress={() => void run(() => join.mutateAsync(code))}
        />
      </Card>
      <FormError message={error} />
    </>
  );
}

function FoodSafetySummary({ m }: { m: HouseholdMember }) {
  if (!m.food_safety) {
    return (
      <Text variant="caption" tone="secondary">
        Has not shared allergies or diet
      </Text>
    );
  }
  const fs = m.food_safety;
  const allergies =
    fs.allergy_status === 'unknown'
      ? 'Allergies not answered yet'
      : fs.allergies.length === 0
        ? 'No known allergies'
        : `Allergies: ${fs.allergies.map((a) => `${a.custom_name ?? allergenLabel(a.allergen)}${a.severity === 'severe' ? ' (severe)' : ''}`).join(', ')}`;
  return (
    <>
      <Text variant="caption">{allergies}</Text>
      {fs.dietary_restrictions.length > 0 ? <Text variant="caption">{`Diet: ${fs.dietary_restrictions.join(', ')}`}</Text> : null}
    </>
  );
}

function MemberRow({ m, h }: { m: HouseholdMember; h: Household }) {
  const { spacing } = useTheme();
  const setRole = useSetMemberRole();
  const remove = useRemoveMember();
  const { error, run } = useAction();
  const [confirm, setConfirm] = useState<'remove' | 'owner' | null>(null);
  const manage = h.your_role === 'owner' && !m.is_you;
  return (
    <Card style={{ gap: spacing.xs }}>
      <Text variant="bodyStrong">{`${m.display_name}${m.is_you ? ' (you)' : ''} · ${ROLE_LABEL[m.role]}`}</Text>
      <FoodSafetySummary m={m} />
      {manage && confirm === null ? (
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          {m.role !== 'adult' ? <Chip label="Make adult" onPress={() => void run(() => setRole.mutateAsync({ userId: m.user_id, role: 'adult' }))} /> : null}
          {m.role !== 'member' ? <Chip label="Make member" onPress={() => void run(() => setRole.mutateAsync({ userId: m.user_id, role: 'member' }))} /> : null}
          <Chip label="Make owner" onPress={() => setConfirm('owner')} />
          <Chip label="Remove" onPress={() => setConfirm('remove')} />
        </View>
      ) : null}
      {manage && confirm ? (
        <View style={{ gap: spacing.xs }}>
          <Text variant="caption">
            {confirm === 'owner'
              ? `${m.display_name} will manage the household and you will become an adult.`
              : `${m.display_name} will leave the household. Their own account is not affected.`}
          </Text>
          <ButtonRow>
            <Button
              title={confirm === 'owner' ? 'Hand over' : 'Remove'}
              variant="secondary"
              onPress={() =>
                void run(() => (confirm === 'owner' ? setRole.mutateAsync({ userId: m.user_id, role: 'owner' }) : remove.mutateAsync(m.user_id))).then(() =>
                  setConfirm(null),
                )
              }
            />
            <Button title="Cancel" variant="ghost" onPress={() => setConfirm(null)} />
          </ButtonRow>
        </View>
      ) : null}
      <FormError message={error} />
    </Card>
  );
}

function MySharing({ me }: { me: HouseholdMember }) {
  const { spacing } = useTheme();
  const update = useUpdateMyMembership();
  const { error, run } = useAction();
  const [name, setName] = useState(me.display_name);
  const value = update.isPending && update.variables?.share_food_safety !== undefined ? update.variables.share_food_safety : me.share_food_safety;
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">Your sharing</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Text>Share my allergies and diet</Text>
          <Text tone="secondary" variant="caption">
            Lets your household see them and check foods against them. Your weight, goals, meals and other health
            details are never shared. You can turn this off at any time.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Share my allergies and diet"
          value={value}
          disabled={update.isPending}
          onValueChange={(v) => void run(() => update.mutateAsync({ share_food_safety: v }))}
        />
      </View>
      <TextField label="Name shown to your household" autoCapitalize="words" autoComplete="name" textContentType="name" value={name} onChangeText={setName} maxLength={40} />
      {name.trim() !== me.display_name && name.trim().length > 0 ? (
        <Button title="Save name" variant="secondary" onPress={() => void run(() => update.mutateAsync({ display_name: name.trim() }))} />
      ) : null}
      <FormError message={error} />
    </Card>
  );
}

function Invites({ h }: { h: Household }) {
  const { spacing } = useTheme();
  const invites = useHouseholdInvites(true);
  const create = useCreateInvite();
  const revoke = useRevokeInvite();
  const { error, run } = useAction();
  const [fresh, setFresh] = useState<HouseholdInvite | null>(null);
  const roles: ('member' | 'adult')[] = h.your_role === 'owner' ? ['member', 'adult'] : ['member'];
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">Invite someone</Text>
      <Text tone="secondary">They need their own NutriQ account. Codes work once and expire after 7 days.</Text>
      <ButtonRow>
        {roles.map((r) => (
          <Button
            key={r}
            title={r === 'adult' ? 'Invite an adult' : 'Invite a member'}
            variant="secondary"
            loading={create.isPending && create.variables === r}
            onPress={() => void run(async () => setFresh(await create.mutateAsync(r)))}
          />
        ))}
      </ButtonRow>
      {fresh?.code ? (
        <View style={{ gap: spacing.xs }} accessibilityLabel="New invite code">
          <Text variant="h2" selectable>
            {fresh.code}
          </Text>
          <Text variant="caption" tone="secondary">
            Copy it now: we only show it once.
          </Text>
          <Button
            title="Share code"
            variant="ghost"
            onPress={() => void Share.share({ message: `Join my household on NutriQ with this code: ${fresh.code}` })}
          />
        </View>
      ) : null}
      {(invites.data?.items ?? []).map((i) => (
        <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="caption" style={{ flex: 1 }}>
            {`${ROLE_LABEL[i.role]} invite, expires ${new Date(i.expires_at).toLocaleDateString()}`}
          </Text>
          <Chip label="Cancel" onPress={() => void run(() => revoke.mutateAsync(i.id))} />
        </View>
      ))}
      <FormError message={error} />
    </Card>
  );
}

function LeaveCard({ h }: { h: Household }) {
  const { spacing } = useTheme();
  const leave = useLeaveHousehold();
  const { error, run } = useAction();
  const [confirm, setConfirm] = useState(false);
  const alone = h.members.length === 1;
  const owner = h.your_role === 'owner';
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">{owner ? 'Leave or delete' : 'Leave household'}</Text>
      {owner && !alone ? (
        <Text tone="secondary">Make someone else the owner before you leave, or delete the household for everyone.</Text>
      ) : null}
      {confirm ? (
        <View style={{ gap: spacing.xs }}>
          <Text>{owner ? 'Delete this household? Everyone’s own account and data stay as they are.' : 'Leave this household?'}</Text>
          <Button
            title={owner ? 'Delete household' : 'Leave'}
            variant="secondary"
            loading={leave.isPending}
            onPress={() => void run(() => leave.mutateAsync(owner))}
          />
          <Button title="Cancel" variant="ghost" onPress={() => setConfirm(false)} />
        </View>
      ) : (
        <Button title={owner ? 'Delete household' : 'Leave household'} variant="ghost" onPress={() => setConfirm(true)} />
      )}
      <FormError message={error} />
    </Card>
  );
}

export function HouseholdScreen() {
  const q = useHousehold();
  const h = q.data;
  const me = h?.members.find((m) => m.is_you);
  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: h ? h.name : 'Household' }} />
      {q.isPending ? (
        <CardSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !h || !me ? (
        <NoHousehold />
      ) : (
        <>
          {me ? <MySharing me={me} /> : null}
          <Text variant="h2">{`Members (${h.members.length})`}</Text>
          {h.members.map((m) => (
            <MemberRow key={m.user_id} m={m} h={h} />
          ))}
          {h.your_role !== 'member' ? <Invites h={h} /> : null}
          <LeaveCard h={h} />
        </>
      )}
    </Screen>
  );
}
