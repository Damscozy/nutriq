import { expect, it } from 'vitest';

import { niceMax } from './chart';
import { daysFromNow, firstAppStoreDate, micros, minor, percentChange, plainAmount } from './format';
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
