/** Lets caches, reminders and the widget clear themselves on sign-out, without anyone knowing about the others. */
const listeners = new Set<() => void>();

export function onSignOut(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

const before = new Set<() => Promise<void>>();

/** For what still needs the session, such as telling the server to forget this phone. */
export function beforeSignOut(l: () => Promise<void>): () => void {
  before.add(l);
  return () => before.delete(l);
}

/** Never fails, and never holds up signing out for long: the phone may be offline. */
export async function finishBeforeSignOut(limitMs = 3000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, limitMs);
  });
  await Promise.race([Promise.allSettled([...before].map((l) => l())), limit]);
  clearTimeout(timer);
}

export function announceSignOut(): void {
  listeners.forEach((l) => l());
}
