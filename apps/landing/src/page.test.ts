import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { FOODS, total } from './foods';

const config = readFileSync(resolve(__dirname, '../../../backend/internal/config/config.go'), 'utf8');
const catalogue = JSON.parse(readFileSync(resolve(__dirname, '../../../backend/internal/foods/seeddata/foods.json'), 'utf8')) as Array<{
  slug: string;
  servings: Array<{ default?: boolean; grams: number }>;
  price_ngn_per_100g?: number;
  allergens: Array<{ allergen: string }>;
  nutrition?: { estimate?: { energy_kcal?: number; protein?: number } };
}>;
import { DeleteAccount, Legal, LEGAL_VERSION } from './Legal';
import { Page } from './Page';
import { site } from './site';

const render = (s = site) => {
  document.body.innerHTML = renderToStaticMarkup(createElement(Page, { site: s }));
};
const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;

describe('store buttons', () => {
  it('link to the listings once they exist', () => {
    render({ ...site, appStoreUrl: 'https://apps.apple.com/app/id1', playStoreUrl: 'https://play.google.com/store/apps/details?id=x' });
    expect([...document.querySelectorAll<HTMLAnchorElement>('a.store')].map((a) => a.href)).toEqual([
      'https://apps.apple.com/app/id1',
      'https://play.google.com/store/apps/details?id=x',
      'https://apps.apple.com/app/id1',
      'https://play.google.com/store/apps/details?id=x',
    ]);
  });
  it('say "Coming soon" and are not links until then', () => {
    render({ ...site, appStoreUrl: '', playStoreUrl: '' });
    expect(document.querySelectorAll('a.store')).toHaveLength(0);
    expect($('.stores').textContent).toContain('Coming soon to the App Store');
  });
});

describe('Terms and Privacy', () => {
  const show = (doc: 'privacy' | 'terms', s = site) => {
    document.body.innerHTML = renderToStaticMarkup(createElement(Legal, { doc, site: s }));
  };
  it('carry the version the server records at sign-up', () => {
    for (const name of ['TERMS_VERSION', 'PRIVACY_VERSION']) expect(config).toContain(`get("${name}", "${LEGAL_VERSION}")`);
  });
  it.each(['privacy', 'terms'] as const)('%s: every contents link has its section', (doc) => {
    show(doc);
    const links = [...document.querySelectorAll('.legal nav a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual([...document.querySelectorAll('.legal section')].map((s) => `#${s.id}`));
  });
  it('show the contact address only once there is one', () => {
    show('privacy', { ...site, contactEmail: '' });
    expect(document.querySelectorAll('[href^="mailto:"]')).toHaveLength(0);
    show('privacy', { ...site, contactEmail: 'help@example.com' });
    expect(document.querySelectorAll('[href^="mailto:help@example.com"]')).toHaveLength(1);
  });
});

it('the delete page signs in, deletes the account and says so', async () => {
  document.body.innerHTML = renderToStaticMarkup(createElement(DeleteAccount));
  const calls: string[] = [];
  let answer = Response.json({ error: { message: 'Wrong email or password.' } }, { status: 401 });
  globalThis.fetch = async (url, init) => {
    calls.push(`${init!.method} ${url}`);
    return init!.method === 'DELETE' ? new Response(null, { status: 204 }) : answer;
  };
  await import('./delete');
  $<HTMLInputElement>('[name=email]').value = 'ada@example.com';
  $<HTMLInputElement>('[name=password]').value = 'x';
  const send = () => $('form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
  send();
  await vi.waitFor(() => expect($('[role=alert]').textContent).toBe('Wrong email or password.'));
  expect(calls).toEqual(['POST /api/v1/auth/login']);
  answer = Response.json({ data: { tokens: { access_token: 't' } } });
  send();
  await vi.waitFor(() => expect($('#gone').hidden).toBe(false));
  expect(calls.at(-1)).toBe('DELETE /api/v1/me');
});

describe('foods', () => {
  it.each(FOODS)('$name matches the app’s catalogue', (f) => {
    const seed = catalogue.find((c) => c.slug === f.id)!;
    const grams = seed.servings.find((s) => s.default)!.grams;
    expect(f.naira).toBe(Math.round((seed.price_ngn_per_100g! * grams) / 100));
    expect(!!f.peanut).toBe(seed.allergens.some((a) => a.allergen === 'peanut'));
    const estimate = seed.nutrition && 'estimate' in seed.nutrition ? seed.nutrition.estimate : undefined;
    if (estimate) {
      expect(f.kcal).toBeCloseTo((estimate.energy_kcal! * grams) / 100, 0);
      expect(f.protein).toBeCloseTo((estimate.protein! * grams) / 100, 0);
    }
  });
  it('adds up', () => expect(total(['jollof-rice', 'beef-suya'])).toEqual({ kcal: '635', protein: '35 g', naira: '₦2,200' }));
});

describe('the page’s script', () => {
  beforeAll(async () => {
    render();
    window.matchMedia ??= () => ({ matches: true }) as MediaQueryList;
    globalThis.IntersectionObserver ??= class {
      observe() { }
    } as unknown as typeof IntersectionObserver;
    HTMLMediaElement.prototype.play = async () => { };
    globalThis.fetch = async () => new Response('clip');
    URL.createObjectURL = () => 'blob:clip';
    await import('./main');
  });
  it('jumps to a part of the demo', async () => {
    $('[data-at="7.7"]').click();
    await vi.waitFor(() => expect($<HTMLVideoElement>('video').currentTime).toBe(7.7));
  });
  it('takes suya off and blocks it for a peanut allergy', () => {
    const suya = $<HTMLButtonElement>('[data-food=beef-suya]');
    suya.click();
    expect($('[data-sum=kcal]').textContent).toBe('1,110');
    $('#peanut').click();
    expect($('[data-sum=kcal]').textContent).toBe('850');
    expect(suya.disabled).toBe(true);
    expect(suya.textContent).toContain('Has groundnut');
  });
});
