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
