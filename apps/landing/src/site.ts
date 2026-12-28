/** The addresses on the landing page. This is the only file to edit when one of them changes. */
export interface Site {
  /** Where the page lives, without a slash at the end. Used for link previews. */
  url: string;
  /** The listing addresses. While one is empty, its button says "Coming soon" and is not a link. */
  appStoreUrl: string;
  playStoreUrl: string;
  /** Where people write about their data or account. Shown on the Terms and Privacy pages once it is set. */
  contactEmail: string;
  /** The registered business or person behind NutriQ, with its address. Shown on the same pages once it is set. */
  company: string;
}

export const site: Site = {
  url: 'https://nutriq-api.oainbloom27.workers.dev',
  appStoreUrl: '', // https://apps.apple.com/app/id0000000000, the number is in App Store Connect
  playStoreUrl: '', // https://play.google.com/store/apps/details?id=com.nutriq.app, once it is published
  contactEmail: '',
  company: '',
};
