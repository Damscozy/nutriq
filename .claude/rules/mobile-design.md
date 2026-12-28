---
paths:
  - "apps/mobile/src/**/*.tsx"
---

# Mobile screens: scene, sheet, character, motion

Applies to every screen in `apps/mobile`. To build or restyle a screen, use the `playful-app-motion` skill. Colours, type and wording are in `docs/design-style.md`.

## Layout

- First-run and milestone pages: a flat colour scene above, a white sheet below. Use `<Screen field top stage footer>`; never build a second version of it.
- The scene holds the title and Rodo. The sheet holds the controls. The main button is pinned at the bottom.
- One question per page. If the fields do not fit with the keyboard open, split the page.
- Pages inside the app stay near white, open with one big number, and use colour only on a few cards.
- A page without a big number opens with `PageHead`. Its route uses `backOnly` in `app/_layout.tsx`, so the title shows once.
- Set a number in a known range with `Dial`, not a text field.
- Put white stickers on a coloured disc (`fields[fieldFor(name)]`), or they vanish on white.
- Give every input the `icon` that fits what goes in it (`fieldIcons.ts`). Controls such as the password eye go on the right.

## Motion

- Use `components/ui/motion.tsx`: `Title`, `Appear`, `Pop`, `RollingNumber`, `useGlide`, `Confetti`. Add to it only when none fits.
- Something moves because the person did something or the page changed. Nothing loops.
- Rodo stays in place between steps. The page around it changes.
- Never use Reanimated's `entering` for anything the person needs: when it is dropped, the view stays invisible. Entrances are style animations (`useEntrance` in `motion.tsx`), so the page is correct even if one never runs.
- Nothing may push the page around after a tap: reserve the space, or wait before showing a short-lived note.
- Never use `Alert` or a bare `Modal`. Ask with `confirm({ title, message, action, danger, onConfirm })`, and put forms, pickers and choices in `BottomSheet` (`@/components/ui`), with Rodo or a sticker in `stands` and the main button in `footer`. Do not ask for confirmation inside a card.
- Controls work at once. Never wait for an animation before accepting a tap.
- With Reduce Motion on, everything appears in place. A plain style transition must use `useGlide`, which checks the setting.

## Character

- Rodo speaks in five words or fewer, in `Scene`. Its words are company, not information: the page text must be complete without them.
- It reacts to the act of answering, never to the answer. No comment on weight, food or amounts.
- `Confetti` marks a finished milestone only. Never use it for eating less, or for a purchase the server has not confirmed.

## Before you finish

- Record the change on Android and look at the frames, including a fast tap right after an answer changes.
- Check light and dark, the keyboard open, 320 pt wide, largest text, and Reduce Motion.
