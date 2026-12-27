import { StyleSheet } from 'react-native';

import { renderWithProviders } from '@/test-utils/render';

import { TabIcon } from '../TabIcon';

const moving = (json: unknown): number => {
  const node = json as { props?: { style?: never }; children?: unknown[] } | null;
  const own = (StyleSheet.flatten(node?.props?.style) as { animationName?: unknown } | undefined)?.animationName ? 1 : 0;
  return own + (node?.children ?? []).reduce<number>((n, c) => n + (typeof c === 'object' ? moving(c) : 0), 0);
};

it('a tab icon rests until it is tapped, then moves in parts', async () => {
  const still = await renderWithProviders(<TabIcon name="assistant" color="#000" />);
  expect(moving(still.toJSON())).toBe(0);
  const tapped = await renderWithProviders(<TabIcon name="assistant" color="#000" active={{ pill: '#ccc', paper: '#fff' }} play={1} />);
  // The pill, the bubble and its three dots.
  expect(moving(tapped.toJSON())).toBe(5);
});
