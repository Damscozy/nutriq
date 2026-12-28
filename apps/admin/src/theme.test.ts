import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

it('follows the device until someone chooses, and keeps the choice', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  const { setDark, useDark } = await import('./theme');
  const box = document.createElement('div');
  const Show = () => (useDark() ? 'dark' : 'light');
  await act(async () => createRoot(box).render(createElement(Show)));
  expect(box.textContent).toBe('dark');
  await act(async () => setDark(false));
  expect(box.textContent).toBe('light');
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(localStorage.getItem('nutriq.theme')).toBe('light');
});
