import type { legalUrls } from '../legal';

const KEYS = ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_TERMS_URL'] as const;

function load(vars: Partial<Record<(typeof KEYS)[number], string>>) {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, vars);
  let urls!: typeof legalUrls;
  jest.isolateModules(() => {
    urls = require('../legal').legalUrls;
  });
  return urls;
}

afterAll(() => KEYS.forEach((k) => delete process.env[k]));

test('the legal pages sit beside the live API', () => {
  expect(load({ EXPO_PUBLIC_API_URL: 'https://api.example.com/api/v1/' })).toEqual({
    terms: 'https://api.example.com/terms',
    privacy: 'https://api.example.com/privacy',
    subscriptionTerms: 'https://api.example.com/terms#paid',
  });
});

test('a local API has no legal pages', () => {
  expect(load({ EXPO_PUBLIC_API_URL: 'http://localhost:8080/api/v1' }).privacy).toBeNull();
});

test('a set address wins', () => {
  expect(load({ EXPO_PUBLIC_API_URL: 'https://api.example.com/api/v1', EXPO_PUBLIC_TERMS_URL: 'https://nutriq.example/t' }).terms).toBe('https://nutriq.example/t');
});
