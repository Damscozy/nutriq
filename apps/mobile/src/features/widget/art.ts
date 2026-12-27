import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { widgetsDirectory } from 'expo-widgets';

/** Pictures the widget can show, by name. New ones can ship in an over-the-air update. */
const ART: Record<string, number> = {
  rodo: require('@/assets/images/widget/rodo.png'),
  egg: require('@/assets/images/widget/egg.png'),
  apple: require('@/assets/images/widget/apple.png'),
  rice: require('@/assets/images/widget/rice.png'),
  peanut: require('@/assets/images/widget/peanut.png'),
  pot: require('@/assets/images/widget/pot.png'),
  plate: require('@/assets/images/widget/plate.png'),
  new_year: require('@/assets/images/widget/new_year.png'),
  christmas: require('@/assets/images/widget/christmas.png'),
  valentines: require('@/assets/images/widget/valentines.png'),
  ramadan: require('@/assets/images/widget/ramadan.png'),
  eid: require('@/assets/images/widget/eid.png'),
  easter: require('@/assets/images/widget/easter.png'),
  independence: require('@/assets/images/widget/independence.png'),
};

let copying: Promise<Record<string, string>> | undefined;

/**
 * Copies the pictures to the folder the widget can read, and gives each one's address there. Everyone waits for the
 * same copy, so widget updates keep their order and sign-out always has the last word.
 */
export function widgetArt(): Promise<Record<string, string>> {
  copying ??= copyArt().catch(() => {
    copying = undefined;
    return {};
  });
  return copying;
}

async function copyArt(): Promise<Record<string, string>> {
  const dir = widgetsDirectory;
  if (!dir) return {};
  const copied = await Promise.all(
    Object.entries(ART).map(async ([name, module]) => {
      const asset = await Asset.fromModule(module).downloadAsync();
      const uri = asset.localUri ?? asset.uri;
      // Android release builds keep pictures as named resources, not files. The widget reads those by name.
      if (!uri.includes(':')) return [name, uri];
      // The hash gives changed artwork a new address, so the widget never shows an old copy.
      const file = new File(dir, `${name}-${asset.hash}.png`);
      if (!file.exists) await new File(uri).copy(file);
      return [name, file.uri];
    }),
  );
  return Object.fromEntries(copied);
}
