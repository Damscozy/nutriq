import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import catalogue from '../../../services/api/internal/foods/seeddata/foods.json';
import { FOODS, total } from './foods';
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
      observe() {}
    } as unknown as typeof IntersectionObserver;
    HTMLMediaElement.prototype.play = async () => {};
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
