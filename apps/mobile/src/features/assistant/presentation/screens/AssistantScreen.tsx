import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, Chip, ErrorState, Screen, Text, Wrap } from '@/components/ui';
import { Mascot } from '@/components/ui/Mascot';
import { Title } from '@/components/ui/motion';
import { useTheme } from '@/theme';

import { useAssistantViewModel } from '../viewmodels/useAssistantViewModel';

export function AssistantScreen() {
  const { fields, spacing } = useTheme();
  const { state, actions } = useAssistantViewModel();

  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Title>Nutrition assistant</Title>
        </View>
        <Mascot size={96} mood={state.switchedOff ? 'asleep' : 'happy'} />
      </View>
      {state.loading ? (
        <CardSkeleton />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={actions.retry} />
      ) : !state.configured ? (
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
          <Button title="Start a new conversation" disabled={!state.online} loading={state.creating} onPress={() => actions.start()} />
          <FormError message={state.createError} />
          {state.suggestions.length > 0 ? (
            <View style={{ gap: spacing.sm }}>
              <Text variant="h2">Try asking</Text>
              <Wrap gap="sm">
                {state.suggestions.map((s) => (
                  <Chip key={s} label={s} onPress={state.online ? () => actions.start(s) : undefined} />
                ))}
              </Wrap>
            </View>
          ) : null}
          {state.conversations.length > 0 ? <Text variant="h2">Recent conversations</Text> : null}
          {state.conversations.map((c) => (
            <Card key={c.id} onPress={() => actions.open(c.id)} accessibilityLabel={`Open conversation ${c.title}`} style={{ gap: spacing.xxs }}>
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
