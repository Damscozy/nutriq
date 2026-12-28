const fs = require('fs');
const path = require('path');
const { withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');

/**
 * What the Expo template leaves open in a release build:
 * - Android signs release builds with a debug key that is public, so anyone could make an "update" that a phone accepts
 *   over the real app, with access to its data. `prod` release builds use the private key from `make android-key`
 *   instead, and stop when it is missing. EAS builds sign with the key kept by EAS.
 * - The JavaScript goes into the app with its original names. Minifying removes them, as `make ota` already does.
 */
const LOAD_KEY = `// The private release key (make android-key). EAS builds bring their own.
def releaseKeyFile = new File(System.getenv('NUTRIQ_ANDROID_KEY') ?: System.getProperty('user.home') + '/.nutriq/android-release.properties')
def useReleaseKey = System.getenv('APP_FLAVOR') == 'prod' && System.getenv('EAS_BUILD') != 'true'
def releaseKey = new Properties()
if (useReleaseKey && releaseKeyFile.exists()) releaseKeyFile.withInputStream { releaseKey.load(it) }
if (System.getenv('EAS_BUILD') != 'true' && System.getenv('ALLOW_DEBUG_SIGNING') != '1' && releaseKey.isEmpty() && gradle.startParameter.taskNames.any { it =~ /(?i)(prodRelease|(assemble|bundle|install|build)(Release|Prod)?$)/ }) {
    throw new GradleException("The release key is missing: \${releaseKeyFile}. Run 'make android-key' once, or copy the key from your backup, then build with 'make apk'.")
}

android {`;

const SIGNING_CONFIG = `    signingConfigs {
        if (!releaseKey.isEmpty()) {
            nutriq {
                storeFile new File(releaseKeyFile.parentFile, releaseKey['storeFile'])
                storePassword releaseKey['storePassword']
                keyAlias releaseKey['keyAlias']
                keyPassword releaseKey['storePassword']
            }
        }
`;

function replaceOnce(text, find, next) {
  const out = text.replace(find, () => next);
  if (out === text) throw new Error(`withReleaseHardening: ${find} not found in app/build.gradle`);
  return out;
}

const withAndroid = (config) =>
  withAppBuildGradle(config, (c) => {
    let gradle = c.modResults.contents;
    if (gradle.includes('releaseKeyFile')) return c;
    gradle = replaceOnce(gradle, /^android \{/m, LOAD_KEY);
    gradle = replaceOnce(gradle, /^ {4}signingConfigs \{\n/m, SIGNING_CONFIG);
    gradle = replaceOnce(
      gradle,
      /(?<=^ {8}release \{\n(?: {12}\/\/.*\n)*) {12}signingConfig signingConfigs\.debug/m,
      '            signingConfig releaseKey.isEmpty() ? signingConfigs.debug : signingConfigs.nutriq',
    );
    gradle = replaceOnce(gradle, /^ {4}\/\/ extraPackagerArgs = \[\]/m, '    extraPackagerArgs = ["--minify", "true"]');
    c.modResults.contents = gradle;
    return c;
  });

const withIos = (config) =>
  withDangerousMod(config, [
    'ios',
    (c) => {
      const file = path.join(c.modRequest.platformProjectRoot, '.xcode.env');
      const env = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (!env.includes('EXTRA_PACKAGER_ARGS')) fs.writeFileSync(file, `${env.trimEnd()}\nexport EXTRA_PACKAGER_ARGS="--minify true"\n`);
      return c;
    },
  ]);

module.exports = (config) => withIos(withAndroid(config));
