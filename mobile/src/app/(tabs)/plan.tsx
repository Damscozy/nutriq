import { Card, EmptyState, Screen, Text } from '@/components/ui';

export default function Plan() {
  return (
    <Screen edges={['top']}>
      <Text variant="h1" accessibilityRole="header">
        My Plan
      </Text>
      <Card>
        <EmptyState
          emoji="📅"
          title="No meal plan yet"
          message="Once you confirm a plan, your daily, weekly and monthly meals, schedule and recipes will live here."
        />
      </Card>
    </Screen>
  );
}
