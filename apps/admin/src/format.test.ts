import { expect, it } from 'vitest';

import { niceMax } from './chart';
import { ago, daysFromNow, firstAppStoreDate, micros, minor, percent, percentChange, plainAmount } from './format';
import { reason } from './pages/Health';
import { screenName } from './screens';
import { list } from './targets';

it('shows money in its own currency', () => {
  expect(micros(2_000_000_000, 'NGN')).toBe('₦2,000');
  expect(micros(2_500_000, 'USD')).toBe('$2.50');
  expect(minor(200_000, 'NGN')).toBe('₦2,000');
  expect(minor(500, 'JPY')).toBe('¥500'); // yen has no smaller unit
  expect(plainAmount(2_500_500_000)).toBe('2500.5');
});

it('compares amounts', () => {
  expect([percentChange(2000, 2500), percentChange(2000, 1000), percentChange(0, 5)]).toEqual([25, -50, null]);
});

it('offers the first date Apple accepts', () => {
  expect(firstAppStoreDate(new Date('2026-12-28T14:59:00Z'))).toBe('2026-12-29');
  expect(firstAppStoreDate(new Date('2026-12-28T15:00:00Z'))).toBe('2026-12-30');
  expect(daysFromNow(-1, new Date('2026-03-01T00:00:00Z'))).toBe('2026-02-28');
});

it('rounds the chart axis up to a clean, even number', () => {
  expect([0, 2, 3, 7, 11, 95, 480].map(niceMax)).toEqual([2, 2, 4, 8, 20, 100, 600]);
});

it('splits typed lists', () => {
  expect(list(' NG, GH\nKE ')).toEqual(['NG', 'GH', 'KE']);
});

it('never rounds a share to none or all', () => {
  expect([percent(1, 1000), percent(999, 1000), percent(0, 5), percent(5, 5), percent(3, 0)]).toEqual(['1%', '99%', '0%', '100%', '']);
});

it('says how long ago something was', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  expect(['11:59:48', '11:55:00', '09:10:00'].map((t) => ago(`2026-12-28T${t}Z`, now))).toEqual(['12 sec ago', '5 min ago', '2 h ago']);
  expect(ago('2026-12-27T11:00:00Z', now)).toBe('1 day ago');
});

it('names screens and failures in plain words', () => {
  expect([screenName('foods.id'), screenName('new-place')]).toEqual(['One food', 'New place']);
  expect([reason('status_503'), reason('sql_53300'), reason('AI_OUTPUT_ODD')]).toEqual(['It had a server error (503)', 'The database refused (53300)', 'Ai output odd']);
});
