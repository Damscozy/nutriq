/**
 * Which screen is open, for the drop-off report. A screen is named by its place in the app and never by what it shows:
 * a food's page is always `foods.id`, whichever food it is.
 */
import { track } from './analytics';

let open: { screen: string; step?: number } | null = null;

/** Names a route from expo-router's segments: ['foods', '[id]'] is "foods.id" and ['(tabs)'] is "home". */
export function screenName(segments: readonly string[]): string {
  const name = segments
    .filter((s) => !s.startsWith('(') && s !== 'index')
    .map((s) => s.replace(/[^A-Za-z0-9_-]/g, ''))
    .filter(Boolean)
    .join('.');
  return name || 'home';
}

export function screenOpened(screen: string, step?: number): void {
  if (open?.screen === screen && open.step === step) return;
  open = { screen, step };
  track('screen_viewed', open);
}

/** Before sign-in nothing is recorded, so those screens must not be sent once collection starts. */
export function noScreenOpen(): void {
  open = null;
}

/** Sends the open screen again: when collection starts, and when the person comes back to the app. */
export function screenStillOpen(): void {
  if (open) track('screen_viewed', open);
}

/** The app went to the background. The report reads the screen from the event before this one. */
export function appLeft(): void {
  track('app_left');
}
