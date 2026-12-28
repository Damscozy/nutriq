import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, Chip, PageHead, Screen, SectionCard, Text, TextField, Wrap } from '@/components/ui';
import { useTheme } from '@/theme';

import { useFeedbackViewModel } from '../viewmodels/useFeedbackViewModel';

export function FeedbackScreen() {
  const { spacing } = useTheme();
  const { state, actions } = useFeedbackViewModel();
  const { kind } = state;

  return (
    <Screen keyboard>
      <PageHead title="Send feedback" note="A person reads every message." field="lilac" sticker="chat" />
      {state.sent ? (
        <Card style={{ gap: spacing.sm }} accessibilityLabel="Feedback sent">
          <Text variant="h2">Thank you</Text>
          <Text tone="secondary">We read every message. You can see its status below.</Text>
          <Button title="Send more feedback" variant="secondary" onPress={actions.sendMore} />
        </Card>
      ) : (
        <Card style={{ gap: spacing.sm }}>
          <Wrap>
            {state.kinds.map((k) => (
              <Chip key={k.kind} label={k.label} selected={kind === k.kind} onPress={() => actions.set({ kind: k.kind })} />
            ))}
          </Wrap>
          {kind === 'rating' ? (
            <Wrap accessibilityRole="radiogroup" accessibilityLabel="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <Chip key={n} label={`${n} ★`} selected={state.rating === n} onPress={() => actions.set({ rating: n })} />
              ))}
            </Wrap>
          ) : (
            <>
              <Text variant="bodyStrong">Which part of the app?</Text>
              <Wrap>
                {state.areas.map((a) => (
                  <Chip key={a.area} label={a.label} selected={state.area === a.area} onPress={() => actions.set({ area: a.area })} />
                ))}
              </Wrap>
            </>
          )}
          <TextField
            icon="chat"
            label={kind === 'rating' ? 'Anything to add? (optional)' : 'Tell us more'}
            value={state.message}
            onChangeText={(message) => actions.set({ message })}
            multiline
            maxLength={2000}
            hint="Please don't include health details you don't want our team to read."
          />
          <Button title="Send" loading={state.sending} disabled={!state.canSend} onPress={actions.send} />
          <FormError message={state.error} />
        </Card>
      )}

      {state.history.length > 0 ? (
        <SectionCard title="Your feedback">
          {state.history.map((f) => (
            <View key={f.id} style={{ gap: 2 }}>
              <Text variant="bodyStrong">{f.title}</Text>
              {f.note ? <Text tone="secondary">{f.note}</Text> : null}
            </View>
          ))}
        </SectionCard>
      ) : null}
    </Screen>
  );
}
