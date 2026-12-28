import { env } from './env';

/**
 * The Terms and Privacy pages (apps/landing) are served beside the API, so their addresses follow from it. Set the
 * variables only when the pages live somewhere else. A local API doesn't serve them, so there the links stay off.
 */
const server = env.apiUrl?.startsWith('https://') ? env.apiUrl.replace(/\/api\/v1$/, '') : null;
const terms = process.env.EXPO_PUBLIC_TERMS_URL || (server && `${server}/terms`);

export const legalUrls = {
  terms,
  privacy: process.env.EXPO_PUBLIC_PRIVACY_URL || (server && `${server}/privacy`),
  subscriptionTerms: process.env.EXPO_PUBLIC_SUBSCRIPTION_TERMS_URL || (terms && `${terms}#paid`),
};
