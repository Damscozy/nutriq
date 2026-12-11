# NutriQ mobile

Expo SDK 58 · Expo Router · TypeScript (strict) · TanStack Query · Zustand · React Hook Form + Zod · Reanimated.

## Layout

```
src/app/            routes only (Expo Router)
  (auth)/           welcome, sign-in, sign-up, forgot/reset password
  verify-email.tsx
  (onboarding)/     9-step onboarding (resumable)
  (tabs)/           Home, My Plan, Assistant, Progress, Profile
src/components/     ui/ (design system), forms/, charts/, navigation/
src/features/       business logic per domain (hooks, models, step components)
src/services/       api/ (client, endpoints, errors), query/, storage/
src/stores/         Zustand: session, preferences, network
src/theme/          design tokens and theme provider (light + dark)
```

Navigation is guarded in `src/app/_layout.tsx` with `Stack.Protected`, driven by `routeFor()` in
`src/stores/session-store.ts`: signed out → auth, unverified → verify email, not onboarded → onboarding, else tabs.

## Rules

- Colours, spacing, radii and type come from `useTheme()`; never hard-code them.
- Server data lives in TanStack Query; Zustand holds only session/UI/device state.
- Tokens live only in SecureStore. The API base URL comes from `EXPO_PUBLIC_API_URL`.
- Every screen handles loading, empty, error (with retry) and offline states.

## Commands

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npm test            # jest (jest-expo)
npx expo export --platform android   # bundle check
```
