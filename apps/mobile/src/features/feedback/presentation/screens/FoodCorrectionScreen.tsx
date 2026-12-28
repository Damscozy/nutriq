import { FormError } from '@/components/forms/FormError';
import { Button, Card, Chip, PageHead, Screen, Text, TextField, Wrap } from '@/components/ui';
import { useTheme } from '@/theme';

import { useFoodCorrectionViewModel } from '../viewmodels/useFoodCorrectionViewModel';

/**
 * Reports a problem with a catalogue food. The report goes to the nutrition data team for review; it never
 * changes the food by itself.
 */
export function FoodCorrectionScreen() {
  const { spacing } = useTheme();
  const { state, actions } = useFoodCorrectionViewModel();

  if (state.sent) {
    return (
      <Screen>
        <Card style={{ gap: spacing.sm }} accessibilityLabel="Correction sent">
          <Text variant="h2">{"Thanks, we'll check it"}</Text>
          <Text tone="secondary">
            Our nutrition data team reviews every report against a reliable source before anything changes. You can follow it
            under Profile, Send feedback.
          </Text>
          <Button title="Back to the food" onPress={actions.close} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <PageHead title="Report a problem" note={state.foodName} field="peach" sticker="pot" />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="bodyStrong">What looks wrong?</Text>
        <Wrap>
          {state.fields.map((f) => (
            <Chip key={f.field} label={f.label} selected={state.field === f.field} onPress={() => actions.set({ field: f.field })} />
          ))}
        </Wrap>
        <TextField label="What should it be?" icon="check" value={state.suggested} onChangeText={(suggested) => actions.set({ suggested })} maxLength={500} />
        <TextField
          label="Where is that from? (optional)"
          icon="link"
          hint="For example a food label, a recipe or a website."
          value={state.source}
          onChangeText={(source) => actions.set({ source })}
          maxLength={300}
        />
        <TextField label="Anything else? (optional)" icon="note" value={state.message} onChangeText={(message) => actions.set({ message })} multiline maxLength={2000} />
        <Button title="Send report" loading={state.sending} disabled={!state.canSend} onPress={actions.send} />
        <FormError message={state.error} />
      </Card>
    </Screen>
  );
}
