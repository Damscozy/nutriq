import { useSyncExternalStore } from 'react';

/** public/theme.js reads the same key before the page is drawn. */
const KEY = 'nutriq.theme';
const device = () => matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());

const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : device().matches);

/** Follows the device until someone chooses. The choice is kept in this browser. */
export function setDark(dark: boolean) {
  root.dataset.theme = dark ? 'dark' : 'light';
  try {
    localStorage.setItem(KEY, root.dataset.theme);
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
  tell();
}

export const useDark = () =>
  useSyncExternalStore((fn) => {
    listeners.add(fn);
    const d = device();
    d.addEventListener('change', fn);
    return () => {
      listeners.delete(fn);
      d.removeEventListener('change', fn);
    };
  }, isDark);
