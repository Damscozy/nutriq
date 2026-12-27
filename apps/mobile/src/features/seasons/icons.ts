import { type ImageSourcePropType, Platform } from 'react-native';

/** Android leaves the app when its icon changes, so people are told first. */
export const ICON_NOTE = Platform.OS === 'android' ? ' NutriQ will close to make the change.' : '';

export const EVERYDAY_ICON: ImageSourcePropType = require('@/assets/images/icon.png');

/** Previews of the built-in icons, by season id. */
export const SEASON_ICONS: Record<string, ImageSourcePropType> = {
  new_year: require('@/assets/images/seasons/new_year.png'),
  christmas: require('@/assets/images/seasons/christmas.png'),
  valentines: require('@/assets/images/seasons/valentines.png'),
  ramadan: require('@/assets/images/seasons/ramadan.png'),
  eid: require('@/assets/images/seasons/eid.png'),
  easter: require('@/assets/images/seasons/easter.png'),
  independence: require('@/assets/images/seasons/independence.png'),
};
