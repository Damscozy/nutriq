// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

/** The layers of a feature, and what each one may not import. See docs/architecture.md. */
const layer = (files, ...patterns) => ({
  files,
  ignores: ['**/__tests__/**'],
  rules: { 'no-restricted-imports': ['error', { patterns }] },
});

const FRAMEWORK = {
  regex: '^(react|react-native|expo|zustand|@tanstack|@react-native|@expo)([-/]|$)',
  message: 'The domain layer is plain TypeScript. Put this in data or presentation.',
};
const OUTER = {
  regex: '(^@/(services|stores|theme|components|hooks|app)(/|$))|/(data|presentation)/|/di$',
  message: 'The domain layer knows nothing about the layers around it. Describe what it needs in domain/repositories.',
};
const UI_FROM_DATA = { regex: '(^@/(components|theme|app)(/|$))|/presentation/', message: 'The data layer does not know about the UI.' };
const DATA_FROM_UI = {
  regex: '^@/services/(api|storage)/|/data/',
  message: 'Presentation reaches data through a use case from the feature’s di.ts.',
};
const FEATURES = { regex: '^@/(features|app)/', message: 'Shared code does not know about any one feature.' };
const LOGIC_IN_VIEW = {
  regex: '^(@tanstack/|zustand)|^@/(services|stores)/|/(queries|di)$|/state/|/domain/repositories/',
  message: 'Screens and components only draw. Put this in a view model.',
};
const NAVIGATION_IN_VIEW = {
  group: ['expo-router'],
  importNames: ['router', 'useRouter', 'useLocalSearchParams', 'useGlobalSearchParams', 'usePathname', 'useSegments'],
  message: 'Navigation belongs in a view model.',
};

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  layer(['src/features/*/domain/**', 'src/core/**'], FRAMEWORK, OUTER),
  layer(['src/features/*/data/**'], UI_FROM_DATA),
  layer(['src/features/*/presentation/**'], DATA_FROM_UI),
  // Settings kept on the phone are saved straight from their store.
  layer(['src/features/*/presentation/state/**'], { ...DATA_FROM_UI, regex: '^@/services/api/|/data/' }),
  layer(['src/features/*/presentation/{screens,components}/**', 'src/app/**'], DATA_FROM_UI, LOGIC_IN_VIEW, NAVIGATION_IN_VIEW),
  layer(['src/{components,hooks,services,stores,theme,utils,constants}/**'], FEATURES),
]);
