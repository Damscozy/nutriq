/**
 * What decides whether an over-the-air update fits an installed app. The generated android/ and ios/ folders and the
 * server address are left out: they differ from one computer to the next, and a real native change also shows up in
 * app.config.ts, plugins/ or a package.
 * @type {import('@expo/fingerprint').Config}
 */
module.exports = {
  sourceSkips: ['ExpoConfigExtraSection', 'PackageJsonScriptsAll', 'GitIgnore'],
  ignorePaths: ['android/**/*', 'ios/**/*'],
};
