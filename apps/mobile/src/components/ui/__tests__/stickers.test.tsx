import { fireEvent, screen } from '@testing-library/react-native';

import { ACTIVITY_LEVELS, ALLERGENS, DIETARY_RESTRICTIONS, GOALS } from '@/constants/profile-options';
import { renderWithProviders } from '@/test-utils/render';
import { OptionTile } from '../OptionTile';
import { SelectionCard } from '../SelectionCard';
import { isStickerName } from '../Sticker';

describe('stickers', () => {
  it('has a drawing for every illustrated onboarding option', () => {
    const missing = [...GOALS, ...ACTIVITY_LEVELS, ...DIETARY_RESTRICTIONS, ...ALLERGENS].filter((o) => !isStickerName(o.icon)).map((o) => o.value);
    expect(missing).toEqual([]);
  });

  it('never shows a sticker name as text, and keeps choices readable by role', async () => {
    const onPress = jest.fn();
    await renderWithProviders(
      <>
        <OptionTile label="Vegan" icon="leaf" selected={false} onPress={onPress} />
        <SelectionCard title="Lose weight" icon="flame" selected onPress={onPress} />
      </>,
    );
    expect(screen.queryByText('leaf')).toBeNull();
    expect(screen.queryByText('flame')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Lose weight' })).toBeSelected();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Vegan' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
