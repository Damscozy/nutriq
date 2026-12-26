import { router } from 'expo-router';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, Chip, ErrorState, Screen, Text } from '@/components/ui';
import { Mascot } from '@/components/ui/Mascot';
import { useConversations, useCreateConversation, useSuggestions } from '@/features/assistant/hooks';
import { useAssistantStatus } from '@/features/profile/hooks';
import { errorMessage } from '@/services/api/errors';
import { useIsOnline } from '@/stores/network-store';
import { useTheme } from '@/theme';

export default function Assistant() {
  const { fields, spacing } = useTheme();
  const status = useAssistantStatus();
  const configured = status.data?.configured === true;
  const conversations = useConversations(configured);
  const suggestions = useSuggestions(configured);
  const create = useCreateConversation();
  const online = useIsOnline();

  const start = (prompt?: string) =>
    create.mutate(undefined, {
      onSuccess: (c) => router.push({ pathname: '/assistant/[id]', params: { id: c.id, ...(prompt ? { prompt } : {}) } }),
    });

  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Text variant="h1" accessibilityRole="header" style={{ flex: 1 }}>
          Nutrition assistant
        </Text>
        <Mascot size={96} mood={status.data && !configured ? 'asleep' : 'happy'} />
      </View>
      {status.isPending ? (
        <CardSkeleton />
      ) : status.isError ? (
        <ErrorState error={status.error} onRetry={() => void status.refetch()} />
      ) : !configured ? (
        <Card style={{ gap: spacing.xs, backgroundColor: fields.lilac }}>
          <Text variant="bodyStrong">The assistant isn’t switched on yet</Text>
          <Text tone="secondary">
            This NutriQ server doesn’t have an AI provider configured, so chat is unavailable. Meal plans still work with the rule-based planner in
            My Plan.
          </Text>
        </Card>
      ) : (
        <>
          <Text tone="secondary">
            Ask about meals, swaps, portions or your plan. The assistant uses your profile and only suggests foods that fit your restrictions. It
            gives general guidance, not medical advice.
          </Text>
          <Button title="Start a new conversation" disabled={!online} loading={create.isPending} onPress={() => start()} />
          {create.error ? <FormError message={errorMessage(create.error)} /> : null}
          {suggestions.data?.length ? (
            <View style={{ gap: spacing.sm }}>
              <Text variant="h2">Try asking</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                {suggestions.data.map((s) => (
                  <Chip key={s} label={s} onPress={online ? () => start(s) : undefined} />
                ))}
              </View>
            </View>
          ) : null}
          {conversations.data?.length ? <Text variant="h2">Recent conversations</Text> : null}
          {conversations.data?.map((c) => (
            <Card key={c.id} onPress={() => router.push({ pathname: '/assistant/[id]', params: { id: c.id } })} accessibilityLabel={`Open conversation ${c.title}`} style={{ gap: spacing.xxs }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {c.title}
              </Text>
              {c.last_message_preview ? (
                <Text variant="caption" tone="secondary" numberOfLines={2}>
                  {c.last_message_preview}
                </Text>
              ) : null}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
