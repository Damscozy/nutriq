# NutriQ visual style

A friendly tool that happens to be drawn. Food stickers, one character, big plain numbers.

## Where it comes from

- [Wobbo](https://wobbostudio.serverpod.space/) and [Wobblewish](https://wobblewish.com): sticker characters that react to what the user does. Only their page text could be read while this was written, not their visuals.
- The [cscoderr skills](https://github.com/cscoderr/skills) (MIT), mainly `illustrated-motion-apps` and `mascot-onboarding`: the rules on layers, motion, one character per flow and careful wording about food.

Every drawing here is original to NutriQ. No artwork or code was copied. Wobbo itself is a Flutter package and is not used.

## Rules

1. **The number leads.** Home opens with calories left at 68 pt. Rodo stands beside it and never replaces it.
2. **Three layers.** A near-white page, white cards with a soft shadow, and stickers that stand free. A few strong cards use a colour field.
3. **First run is a scene and a sheet.** On welcome, sign-in and onboarding, Rodo stands on a field of colour and the controls sit on a white sheet below (`Screen` with `stage`). These pages always use the light theme (`FirstRunTheme`).
4. **One character.** Rodo, a scotch bonnet, stays on stage through onboarding. The page colour and its prop change per step.
5. **Colour has an owner.** Home yolk, My Plan leaf, Assistant lilac, Progress sky, Profile peach. Meal slots keep one field and sticker everywhere.
6. **Neutral about food.** No praise for eating less, no red for eating more.

## Tokens (`apps/mobile/src/theme/tokens.ts`)

| Token | Light | Dark |
|---|---|---|
| Page | `#FAF9FC` | `#1C1023` |
| Card | `#FFFFFF` | `#2B1B34` |
| Text | `#2A1533` | `#F8F3FB` |
| Action | `#076336` | `#7BDC8F` |

`fields` holds the five flat colours. Text, secondary text, actions and errors meet 4.5:1 on each one, and a test checks it. Headings and numbers use Bricolage Grotesque; everything else uses Inter.

## Stickers (`components/ui/Sticker.tsx`)

Flat shapes on a 100 x 100 grid, with a white die-cut edge drawn for you. To add one, add its list of shapes. Use two to four colours from `stickerColors`, one highlight at the upper left, and check that it reads at 40 pt. Stickers are decorative, so the words beside them must say everything.

The shapes live in `components/ui/stickerShapes.ts`. The admin dashboard and the landing page draw their stickers and Rodo from the same file, so it may only import plain values.

## Input fields

- Every input starts with a line icon that says what goes in it: an envelope for an email, a lock for a password, a banknote for an amount. `TextField` and the admin's `Field` ask for one (`icon`). Only short fields that share a heading, such as day, month and year, go without (`icon={null}`).
- The icon takes the action colour while the field is in use and the error colour when it needs fixing. In a long field it stays beside the first line.
- The right side is for controls: the eye that shows a password, the chevron of a list, a unit.
- The icons live in `components/ui/fieldIcons.ts`, and the admin dashboard uses the same file, so it may only hold plain values. Icons are decorative; the label still says it in words.

## Page heads and sheets

- A page inside the app that has no big number opens with `PageHead`: one coloured card with its title, a short note and a sticker.
- Every dialog is a `BottomSheet`. Rodo stands on its edge for a question, a sticker for a form or a picker (`stands`). The main button goes in `footer`, so it stays in reach while the rest scrolls.
- The time picker is the phone's own clock or wheel inside that sheet.

## Admin dashboard (`apps/admin`)

The same style, for people at work: calm tables and forms, with colour in the page head and the menu.

- Each page has one field and one sticker, set in `App.tsx`. Its menu row, page head, empty lists and sheets wear them.
- `src/BottomSheet.tsx` is the only dialog. It closes with Close, Escape, a press outside or a pull down. Once something is typed, only Close and Escape close it.
- Sign-in uses the scene and sheet. Rodo covers its eyes on the password field.
- `src/styles.css` holds the motion, with the times used by the app, and turns it off with Reduce Motion.

## App icon

Rodo, smiling, as a white-edged sticker on Home's yolk (`#FFC933`). The files in `apps/mobile/assets/images` use the same shapes as `Mascot.tsx`; if Rodo changes there, redraw them. The Android themed icon and notification icon share a one-colour version.

## Small screens and large text

- `useResponsive().tight` is true on a 320 pt phone, and on larger phones once the system text size is raised. Rows that hold two things side by side stack when it is true.
- Text grows up to 1.8x (headings 1.4x to 1.6x). Button labels wrap; they are never cut.
- Put paired buttons in `ButtonRow`. Give chips and pills a wrapping row.
- Check new screens at 320, 390 and 768 pt wide, and at 390 pt with the largest text.

## Motion

The working rules are in [.claude/rules/mobile-design.md](../.claude/rules/mobile-design.md). The method, timings and component list are in [.claude/skills/playful-app-motion](../.claude/skills/playful-app-motion/SKILL.md).

- `PressableScale`: buttons and cards dip to 96.5% and spring back.
- `Mascot`: blinks at uneven gaps, hops and laughs when `reactTo` changes or when tapped, covers its eyes on the password field and lowers one hand when the password is shown. Nothing loops in between.
- With Reduce Motion on, nothing moves; pressing dims instead.
