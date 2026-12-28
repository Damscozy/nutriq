/** The addresses on the landing page. This is the only file to edit when one of them changes. */
export interface Site {
  /** Where the page lives, without a slash at the end. Used for link previews. */
  url: string;
  /** The listing addresses. While one is empty, its button says "Coming soon" and is not a link. */
  appStoreUrl: string;
  playStoreUrl: string;
  /** Shown in the footer once they are set. */
  termsUrl: string;
  privacyUrl: string;
}

export const site: Site = {
  url: 'https://nutriq-api.oainbloom27.workers.dev',
  appStoreUrl: '', // https://apps.apple.com/app/id0000000000, the number is in App Store Connect
  playStoreUrl: '', // https://play.google.com/store/apps/details?id=com.nutriq.app, once it is published
  termsUrl: '',
  privacyUrl: '',
};
