/** Lets caches, reminders and the widget clear themselves on sign-out, without anyone knowing about the others. */
const listeners = new Set<() => void>();

export function onSignOut(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function announceSignOut(): void {
  listeners.forEach((l) => l());
}
