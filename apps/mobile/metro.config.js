const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

config.transformer = {
  ...config.transformer,
  // Spread the defaults first: Expo and Metro set options that Hermes needs.
  minifierConfig: {
    ...config.transformer.minifierConfig,
    compress: {
      ...config.transformer.minifierConfig?.compress,
      drop_console: true,
      drop_debugger: true,
      passes: 2,
    },
    mangle: {
      ...config.transformer.minifierConfig?.mangle,
      toplevel: true,
    },
    output: {
      ...config.transformer.minifierConfig?.output,
      comments: false,
    },
  },
};

module.exports = config;
