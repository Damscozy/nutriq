import { View } from 'react-native';
import { ChoiceChips, FieldGroup, NumberField } from '@/components/forms/fields';
import { Chip } from '@/components/ui/Chip';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { Wrap } from '@/components/ui/Wrap';
import { BUDGET_PERIODS, CURRENCIES } from '@/constants/profile-options';
import { useTheme } from '@/theme';
import type { ProfileBudget } from '@/types/api';
import { formatMoney } from '@/utils/format';

import type { SectionEditorProps } from '../../../domain/models/onboarding';
import { useBudgetSectionViewModel } from '../../viewmodels/useSectionViewModels';
import { Stack } from './Stack';

export function BudgetSection({ value, onChange, errors }: SectionEditorProps<ProfileBudget>) {
  const { spacing } = useTheme();
  const { state, actions } = useBudgetSectionViewModel({ value, onChange });
  const { per, ranges } = state;
  return (
    <Stack>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>Set a food budget</Text>
        <Switch
          value={state.enabled}
          onValueChange={actions.setEnabled}
          accessibilityLabel="Set a food budget"
        />
      </View>
      {state.enabled ? (
        <>
          <FieldGroup title="Budget period" error={errors.budget_period}>
            <ChoiceChips
              options={BUDGET_PERIODS}
              value={value.budget_period}
              onChange={actions.setPeriod}
            />
          </FieldGroup>
          <FieldGroup title="Currency" error={errors.currency}>
            <Wrap>
              {CURRENCIES.map((c) => (
                <Chip key={c} label={c} selected={value.currency === c} onPress={() => actions.setCurrency(c)} />
              ))}
            </Wrap>
          </FieldGroup>
          {ranges.length > 0 ? (
            <FieldGroup title={`Typical range per ${per}`}>
              <Wrap>
                {ranges.map((r) => (
                  <Chip
                    key={r.min}
                    label={`${formatMoney(r.min, value.currency)} – ${formatMoney(r.max, value.currency)}`}
                    selected={state.isChosen(r)}
                    onPress={() => actions.setRange(r)}
                  />
                ))}
              </Wrap>
            </FieldGroup>
          ) : null}
          <NumberField
            key={`${value.currency}-${state.period}-${state.custom}`}
            label={ranges.length ? `Or a custom amount per ${per}` : `Amount per ${per}`}
            icon="money"
            suffix={value.currency}
            keyboardType="number-pad"
            value={state.customAmount}
            onValue={actions.setAmount}
            error={errors.budget_amount}
          />
          <Text variant="caption" tone="secondary" style={{ marginTop: -spacing.sm }}>
            Food prices change often and differ by market. Costs NutriQ shows are estimates to help you plan, not guaranteed prices.
          </Text>
        </>
      ) : (
        <Text tone="secondary">No problem. You can add a budget later from your profile.</Text>
      )}
    </Stack>
  );
}
