import { View } from "react-native";

import { ProgressRing } from "@/components/charts/ProgressRing";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { GOALS } from "@/constants/profile-options";
import { useTheme } from "@/theme";
import type { OnboardingCompleteResponse } from "@/types/api";

const KCAL_PER_G = { protein_g: 4, carbs_g: 4, fat_g: 9 } as const;

/** Shown once onboarding is saved: the main goal and the daily targets the server calculated. */
export function PlanSummary({
  result,
  onContinue,
}: {
  result: OnboardingCompleteResponse;
  onContinue: () => void;
}) {
  const { colors, spacing, radii, elevation } = useTheme();
  const t = result.targets;
  const goal = GOALS.find((g) => g.value === result.profile.goal);
  const changing =
    result.profile.goal === "lose_weight" ||
    result.profile.goal === "gain_weight";
  const macros = [
    { key: "protein_g" as const, label: "Protein", color: colors.water },
    { key: "carbs_g" as const, label: "Carbs", color: colors.carbs },
    { key: "fat_g" as const, label: "Fat", color: colors.fat },
  ];
  return (
    <View style={{ gap: spacing.lg }}>
      <View
        style={[
          elevation.card,
          {
            backgroundColor: colors.secondary,
            borderRadius: radii.xl,
            padding: spacing.lg,
            flexDirection: "row",
            gap: spacing.md,
            borderWidth: 1.5,
            borderColor: colors.primary,
          },
        ]}
      >
        <Text
          style={{ fontSize: 34, lineHeight: 40 }}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          {goal?.icon ?? "🎯"}
        </Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="h2">{`Your goal: ${goal?.label ?? "Eat well"}`}</Text>
          <Text tone="secondary">
            {changing
              ? "Steady wins: about 0.25–0.5 kg a week is a healthy pace. We will track your progress with you."
              : "We will build your meals around this. You can change it any time in your profile."}
          </Text>
        </View>
      </View>

      <View
        style={[
          elevation.card,
          {
            backgroundColor: colors.surface,
            borderRadius: radii.xl,
            padding: spacing.lg,
            gap: spacing.lg,
            borderWidth: 1,
            borderColor: colors.border,
          },
        ]}
      >
        <Text variant="label" tone="secondary">
          Your daily targets
        </Text>
        {t.calories <= 0 ? (
          <Text>
            {t.notes[0] ??
              "Add your date of birth, sex, height and weight in your profile and we will work out your daily calories and macros."}
          </Text>
        ) : (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.lg,
            }}
          >
            <ProgressRing
              value={1}
              size={124}
              stroke={12}
              color={colors.primary}
              center={String(Math.round(t.calories))}
              caption="kcal"
              label={`${Math.round(t.calories)} kilocalories a day`}
            />
            <View style={{ flex: 1, gap: spacing.md }}>
              {macros.map((m) => {
                const share =
                  t.calories > 0
                    ? Math.min(1, (t[m.key] * KCAL_PER_G[m.key]) / t.calories)
                    : 0;
                return (
                  <View
                    key={m.key}
                    style={{ gap: 4 }}
                    accessibilityLabel={`${m.label} ${Math.round(t[m.key])} grams`}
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
                      >{`${Math.round(t[m.key])} g`}</Text>
                    </View>
                    <View
                      style={{
                        height: 6,
                        borderRadius: radii.pill,
                        backgroundColor: colors.track,
                        overflow: "hidden",
                      }}
                    >
                      <View
                        style={{
                          width: `${Math.max(8, share * 100)}%`,
                          height: "100%",
                          borderRadius: radii.pill,
                          backgroundColor: m.color,
                        }}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        )}
        <Text variant="caption" tone="secondary">
          {`Plus about ${(t.water_ml / 1000).toFixed(1)} L of water. These are estimates to guide you, not medical advice.`}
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
