import { Card, CardSkeleton, ErrorState, Screen, Text } from '@/components/ui';
import { useAssistantStatus } from '@/features/profile/hooks';
import { useTheme } from '@/theme';

export default function Assistant() {
  const { spacing } = useTheme();
  const status = useAssistantStatus();
  return (
    <Screen edges={['top']}>
      <Text variant="h1" accessibilityRole="header">
        Nutrition assistant
      </Text>
      {status.isPending ? (
        <CardSkeleton />
      ) : status.isError ? (
        <ErrorState error={status.error} onRetry={() => void status.refetch()} />
      ) : status.data.configured ? (
        <Card tone="secondary" style={{ gap: spacing.xs }}>
          <Text variant="bodyStrong">Your assistant is ready</Text>
          <Text tone="secondary">Conversations are coming to this screen in the next update.</Text>
        </Card>
      ) : (
        <Card style={{ gap: spacing.xs }}>
          <Text variant="bodyStrong">The assistant isn’t switched on yet</Text>
          <Text tone="secondary">
            This NutriQ server doesn’t have an AI provider configured, so chat is unavailable. Everything else in the app still works.
          </Text>
        </Card>
      )}
    </Screen>
  );
}
