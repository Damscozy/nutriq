import { router, type Href } from 'expo-router';

/** Back, or to `fallback` when this page was opened from a link and has nothing behind it. */
export function goBack(fallback: Href): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
