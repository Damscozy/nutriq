import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';
import { SheetsHidden } from '../BottomSheet';
import { confirm, ConfirmSheet } from '../ConfirmSheet';

const ask = (onConfirm: () => void | Promise<unknown>) => act(async () => confirm({ title: 'Sign out?', action: 'Sign out', danger: true, onConfirm }));

it('acts only on the action button, then closes', async () => {
  const onConfirm = jest.fn();
  await renderWithProviders(<ConfirmSheet />);
  await ask(onConfirm);
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  expect(onConfirm).not.toHaveBeenCalled();
  expect(screen.queryByText('Sign out?')).toBeNull();

  await ask(onConfirm);
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Sign out?')).toBeNull();
});

it('stays open and says why when the action fails', async () => {
  await renderWithProviders(<ConfirmSheet />);
  await ask(() => Promise.reject(new Error('offline')));
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(screen.getByText('Sign out?')).toBeOnTheScreen();
  expect(screen.getByText('Something went wrong. Please try again.')).toBeOnTheScreen();
});

it('is hidden while the app is locked', async () => {
  await renderWithProviders(
    <SheetsHidden value={true}>
      <ConfirmSheet />
    </SheetsHidden>,
  );
  await ask(jest.fn());
  expect(screen.queryByText('Sign out?')).toBeNull();
});
