import { View } from "react-native";

import { ProgressRing } from "@/components/charts/ProgressRing";
import { Button } from "@/components/ui/Button";
import { isStickerName, Sticker } from "@/components/ui/Sticker";
import { Text } from "@/components/ui/Text";
import { useResponsive } from "@/hooks/useResponsive";
import { useTheme } from "@/theme";
import type { OnboardingCompleteResponse } from "@/types/api";

import { summarisePlan } from "../../domain/usecases/summary";

/** Shown once onboarding is saved: the main goal and the daily targets the server calculated. */
export function PlanSummary({
  result,
  onContinue,
}: {
  result: OnboardingCompleteResponse;
  onContinue: () => void;
}) {
  const { colors, spacing, radii } = useTheme();
  const { tight } = useResponsive();
  const plan = summarisePlan(result);
  const colour = { protein_g: colors.protein, carbs_g: colors.carbs, fat_g: colors.fat };
  return (
    <View style={{ gap: spacing.lg }}>
      <View
        style={[
          {
            backgroundColor: colors.secondary,
            borderRadius: radii.xl,
            padding: spacing.lg,
            flexDirection: "row",
            gap: spacing.md,
          },
        ]}
      >
        <Sticker name={isStickerName(plan.goalIcon) ? plan.goalIcon : "target"} size={tight ? 56 : 72} tilt={-6} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="h2">{`Your goal: ${plan.goal}`}</Text>
          <Text tone="secondary">
            {plan.goalNote}
          </Text>
        </View>
      </View>

      <View
        style={[
          {
            backgroundColor: colors.surface,
            borderRadius: radii.xl,
            padding: spacing.lg,
            gap: spacing.lg,
          },
        ]}
      >
        <Text variant="label" tone="secondary">
          Your daily targets
        </Text>
        {plan.missing ? (
          <Text>{plan.missing}</Text>
        ) : (
          <View
            style={{
              flexDirection: tight ? "column" : "row",
              alignItems: "center",
              gap: spacing.lg,
            }}
          >
            <ProgressRing
              value={1}
              size={124}
              stroke={12}
              color={colors.primary}
              center={String(plan.calories)}
              caption="kcal"
              label={`${plan.calories} kilocalories a day`}
            />
            <View style={tight ? { alignSelf: "stretch", gap: spacing.md } : { flex: 1, gap: spacing.md }}>
              {plan.macros.map((m) => (
                  <View
                    key={m.key}
                    style={{ gap: 4 }}
                    accessibilityLabel={`${m.label} ${m.grams} grams`}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text variant="label">{m.label}</Text>
                      <Text
                        variant="label"
                        tone="secondary"
                      >{`${m.grams} g`}</Text>
                    </View>
                    <View
                      style={{
                        height: 10,
                        borderRadius: radii.pill,
                        backgroundColor: colors.track,
                        overflow: "hidden",
                      }}
                    >
                      <View
                        style={{
                          width: `${Math.max(8, m.share * 100)}%`,
                          height: "100%",
                          borderRadius: radii.pill,
                          backgroundColor: colour[m.key],
                        }}
                      />
                    </View>
                  </View>
                ))}
            </View>
          </View>
        )}
        <Text variant="caption" tone="secondary">
          {plan.footnote}
        </Text>
      </View>
      <Button
        title="Go to dashboard"
        onPress={onContinue}
        style={{ borderRadius: radii.pill }}
      />
    </View>
  );
}
