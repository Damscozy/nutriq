const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Two Android builds: `prod` is the real app, and `dev` installs beside it as com.nutriq.app.dev. The name, link scheme
 * and update channel come from APP_FLAVOR in app.config.ts, so always build through `make apk` or `make apk-dev`.
 * shortcut: the dev app's home screen widget stays blank, because expo-widgets looks for it under the app's own id.
 * Give dev its own `android.package` if the widget must be tested there.
 */
const FLAVORS = `    flavorDimensions "environment"
    productFlavors {
        dev {
            dimension "environment"
            applicationIdSuffix ".dev"
        }
        prod {
            dimension "environment"
        }
    }
`;

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    if (c.modResults.contents.includes('productFlavors')) return c;
    const next = c.modResults.contents.replace(/^ {4}signingConfigs \{/m, `${FLAVORS}    signingConfigs {`);
    if (next === c.modResults.contents) throw new Error('withFlavors: signingConfigs not found in app/build.gradle');
    c.modResults.contents = next;
    return c;
  });
