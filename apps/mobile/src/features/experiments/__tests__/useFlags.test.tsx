/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { renderWithProviders } from '@/test-utils/render';

jest.mock('@/services/api/endpoints', () => ({
  experimentsApi: { evaluate: jest.fn(), exposure: jest.fn(), conversion: jest.fn() },
}));

import { experimentsApi } from '@/services/api/endpoints';
import { experimentUseCases } from '../di';
import { useExperiment, useExperimentConversion, useFeatureFlag } from '../presentation/queries';

const api = experimentsApi as unknown as { evaluate: jest.Mock; exposure: jest.Mock; conversion: jest.Mock };

function Probe({ expose = false }: { expose?: boolean }) {
  const on = useFeatureFlag('new_home');
  const missing = useFeatureFlag('nope');
  const exp = useExperiment('paywall_copy', expose);
  const convert = useExperimentConversion('paywall_copy');
  return (
    <>
      <Text>{`flag:${on} missing:${missing} variant:${exp.variant}`}</Text>
      <Text onPress={() => void convert('trial_started', 'k1')}>convert</Text>
    </>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  experimentUseCases.forgetExposures();
  api.exposure.mockResolvedValue({ recorded: true });
  api.conversion.mockResolvedValue({ recorded: true });
});

it('defaults to off and control until the server answers', async () => {
  api.evaluate.mockReturnValue(new Promise(() => {}));
  await renderWithProviders(<Probe expose />);
  expect(screen.getByText('flag:false missing:false variant:control')).toBeTruthy();
  expect(api.exposure).not.toHaveBeenCalled();
});

it('uses server values and records one exposure for enrolled users', async () => {
  api.evaluate.mockResolvedValue({
    flags: { new_home: true },
    experiments: { paywall_copy: { variant: 'benefits', enrolled: true, status: 'running' } },
  });
  // Two screens using the same experiment still send one exposure.
  await renderWithProviders(
    <>
      <Probe expose />
      <Probe expose />
    </>,
  );
  expect((await screen.findAllByText('flag:true missing:false variant:benefits')).length).toBe(2);
  await waitFor(() => expect(api.exposure).toHaveBeenCalledWith('paywall_copy'));
  expect(api.exposure).toHaveBeenCalledTimes(1);
  screen.getAllByText('convert')[0]!.props.onPress();
  expect(api.conversion).toHaveBeenCalledWith('paywall_copy', { metric: 'trial_started', idempotency_key: 'k1' });
});

it('does not record exposure for users outside the experiment', async () => {
  api.evaluate.mockResolvedValue({ flags: {}, experiments: { paywall_copy: { variant: 'control', enrolled: false, status: 'running' } } });
  await renderWithProviders(<Probe expose />);
  expect(await screen.findByText('flag:false missing:false variant:control')).toBeTruthy();
  screen.getByText('convert').props.onPress();
  expect(api.exposure).not.toHaveBeenCalled();
  expect(api.conversion).not.toHaveBeenCalled();
});
