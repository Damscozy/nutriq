/** Published legal pages, configured per environment (no production URL is hard-coded). */
export const legalUrls = {
  terms: process.env.EXPO_PUBLIC_TERMS_URL || null,
  privacy: process.env.EXPO_PUBLIC_PRIVACY_URL || null,
  subscriptionTerms: process.env.EXPO_PUBLIC_SUBSCRIPTION_TERMS_URL || process.env.EXPO_PUBLIC_TERMS_URL || null,
};
