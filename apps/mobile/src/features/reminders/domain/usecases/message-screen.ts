/** What a message from the dashboard may open. The server allows the same list (services/api/internal/messages). */
const SCREENS = {
  '': '/',
  plan: '/plan',
  foods: '/foods',
  progress: '/progress',
  recommendations: '/recommendations',
  hydration: '/hydration',
  'subscriptions/paywall': '/subscriptions/paywall',
} as const;

/** Home for anything this version of the app does not know. */
export function messageScreen(screen: string): (typeof SCREENS)[keyof typeof SCREENS] {
  return Object.hasOwn(SCREENS, screen) ? SCREENS[screen as keyof typeof SCREENS] : '/';
}
