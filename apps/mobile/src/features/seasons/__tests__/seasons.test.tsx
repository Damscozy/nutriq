import { act, fireEvent, screen } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import { existsSync } from 'fs';
import { join } from 'path';

import { currentSeason, SEASONS } from '../domain/seasons';

const mockSet = jest.fn(async (icon: string | null) => icon);
let mockFlags: Record<string, boolean> | undefined;
jest.mock('expo-alternate-app-icons', () => ({ supportsAlternateIcons: true, getAppIconName: () => null, setAlternateAppIcon: (i: string | null) => mockSet(i) }));
jest.mock('@/features/experiments/presentation/queries', () => ({ useFlags: () => ({ data: mockFlags && { flags: mockFlags } }) }));

const assets = join(__dirname, '../../../../assets/images');

describe('seasons', () => {
  it('has icon, Android and widget artwork for every season', () => {
    for (const { id } of SEASONS)
      for (const f of [`seasons/${id}.png`, `seasons/${id}-foreground.png`, `widget/${id}.png`]) expect([f, existsSync(join(assets, f))]).toEqual([f, true]);
  });

  it('follows the server, and the first season in the list wins', () => {
    expect(currentSeason(undefined)).toBeNull();
    expect(currentSeason({ 'season.christmas': false })).toBeNull();
    expect(currentSeason({ 'season.christmas': true })?.icon).toBe('Christmas');
    expect(currentSeason({ 'season.christmas': true, 'season.new_year': true })?.icon).toBe('NewYear');
  });

  it('changes the icon only on a tap, and puts the everyday one back when the season ends', async () => {
    const { render } = jest.requireActual<typeof import('@testing-library/react-native')>('@testing-library/react-native');
    const { SeasonCard } = jest.requireActual<typeof import('../presentation/components/SeasonCard')>('../presentation/components/SeasonCard');
    const { useSeasonEnd } = jest.requireActual<typeof import('../presentation/viewmodels/useSeason')>('../presentation/viewmodels/useSeason');
    const App = () => {
      useSeasonEnd();
      return <SeasonCard />;
    };
    mockFlags = { 'season.christmas': true };
    const view = await render(<App />);
    expect(mockSet).not.toHaveBeenCalled();
    await act(async () => void fireEvent.press(screen.getByText('Use this icon')));
    expect(mockSet).toHaveBeenLastCalledWith('Christmas');
    expect(screen.queryByText('Use this icon')).toBeNull();

    // Offline with nothing cached is not the end of a season.
    mockFlags = undefined;
    await view.rerender(<App />);
    expect(mockSet).toHaveBeenCalledTimes(1);

    mockFlags = {};
    await view.rerender(<App />);
    expect(mockSet).toHaveBeenLastCalledWith(null);
  });

  it('waits on Android until the person leaves the app, because changing the icon closes it', async () => {
    const { renderHook } = jest.requireActual<typeof import('@testing-library/react-native')>('@testing-library/react-native');
    const { useAppIcon, useSeasonEnd } = jest.requireActual<typeof import('../presentation/viewmodels/useSeason')>('../presentation/viewmodels/useSeason');
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    const listen = jest.spyOn(AppState, 'addEventListener');
    mockFlags = {};
    const { result } = await renderHook(() => {
      useSeasonEnd();
      return useAppIcon();
    });
    await act(async () => result.current.choose('Christmas'));
    expect(mockSet).toHaveBeenLastCalledWith('Christmas');
    await act(async () => listen.mock.calls.at(-1)![1]('background'));
    expect(mockSet).toHaveBeenLastCalledWith(null);
    os.restore();
    listen.mockRestore();
  });
});
