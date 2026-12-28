---
name: playful-app-motion
description: Design and build playful, character-led mobile screens where a mascot stands on a coloured scene above a white sheet, titles arrive word by word, numbers roll and the character reacts. Use when creating or restyling an app screen, onboarding step, sign-in page, empty state, number input, chart, celebration or recap, or when asked for smooth animations, a mascot, a "Nom" or "Owo" style, or to make an app feel alive. Has ready components for NutriQ (Expo, React Native, Reanimated) and timings for any other app.
---

# Playful app motion

A calm, clear app that happens to have a character living in it. The controls are plain. The life comes from one character, one colour per page, and small reactions to what the person does.

The approach comes from three reference recordings: "Owo", a payments app; "Nom", a calorie counter; and three seconds of a walking leaderboard with badges. Take the approach, not the artwork: draw your own character and pictures, and keep the app's own colours.

## 1. Compose the page

Work from back to front:

1. **Scene.** One flat colour, with a soft lighter circle behind the character. One or two props say what the page is about: a clock for meal times, a scale for weight.
2. **Character.** One, standing on the edge of the sheet so its feet are hidden. It stays there from page to page.
3. **Speech bubble.** A dark pill above the character with five words or fewer.
4. **Sheet.** White, large top corners, holding the controls.
5. **One main button**, pinned at the bottom, full width or bottom right.

Above the scene: a round back button and a dash for each step.

Ask one thing per page. Everyday pages drop the scene: near-white background, one very large number, the character small beside it, and one strongly coloured card.

## 2. Pick the control that shows the answer

| Asking for | Use | Not |
|---|---|---|
| A number in a known range | A ruler under a fixed line, large number above, − and + beside it | A text field |
| One of a few | Picture tiles; the chosen one fills with colour and gets a tick | A dropdown |
| Several of many | Picture tiles or chips with + and a tick | A long checklist |
| A password | A text field; the character covers its eyes, and lowers one hand on Show | |
| Progress to a goal | Fill the card itself | A thin bar in a corner |

## 3. Add motion in this order

Stop when the page feels alive. Every item answers a tap or a page change.

| Moment | What moves | Time |
|---|---|---|
| Page changes | New colour spreads from behind the character | 520 ms, ease out |
| Title | Words rise in one after another | 260 ms each, 45 ms apart |
| Props and bubble | Pop to 110% and settle | 380 ms, 60 ms apart |
| Sheet content | Rises and fades in, slightly after the title | 320 ms, 60 ms apart |
| Number changes | Only the changed digits roll: up from below when it grows, down from above when it falls | 240 ms |
| Dash, fill, width | Eases to the new value | 280 ms |
| Button or tile pressed | Dips to 96.5% and springs back | spring |
| Answer changes | Character hops and laughs, bubble changes | once, 350 ms after input settles |
| Milestone | One fall of confetti | about 2 s |

A ruler gives a light tap of vibration for each mark. Do not vibrate for anything the person did not touch.

An object that belongs to two places should travel between them. In the leaderboard, a tapped badge grows from its row into the detail sheet, then flips through the air and lands on the character's hat. Use this for one special moment, not for ordinary navigation.

## 4. Write for the character

- `asks` on arrival, `thanks` after an answer: "When do we eat?" then "See you then".
- React to the act of answering, not to the answer. "Noted" is right for any weight. "Great!" is not.
- The page must make sense with the bubble removed. Hide the scene from screen readers.

## 5. Build it in NutriQ

```tsx
<Screen
  field="sky"
  page={step}
  keyboard
  top={<StepDashes step={step} total={9} />}
  stage={
    <>
      <Title align="center">Your meal routine</Title>
      <Scene left="plate" right="clock" says="When do we eat?" reactTo={answerCount} />
    </>
  }
  footer={<Button title="Continue" onPress={next} />}>
  <Appear key={step} order={2}>{controls}</Appear>
</Screen>
```

| Need | Component in `apps/mobile/src/components/ui` |
|---|---|
| Scene, sheet, pinned button, colour spread | `Screen` with `field`, `stage`, `top`, `footer`, `rays` |
| Character, circle, props, bubble | `Scene`; the character alone is `Mascot` |
| Words arriving | `Title` in `motion.tsx` |
| Content rising, pictures popping | `Appear`, `Pop` with `order` in `motion.tsx` |
| Digits rolling | `RollingNumber` in `motion.tsx` |
| Width, height, opacity easing | `useGlide` in `motion.tsx` |
| Ruler | `Dial` |
| Coloured card that opens a page inside the app | `PageHead` |
| Any dialog, form or picker over the page | `BottomSheet` with `stands` and `footer`; `confirm()` for a yes or no |
| Picture tiles, cards, chips | `OptionTile`, `SelectionCard`, `Chip` |
| Auth page title with the character | `AuthHeader`, and `usePeek` for password fields |
| Confetti | `Confetti` in `motion.tsx`, last, over the page |

In another app, find its own versions of these first. Build only the ones the page needs, with the times in section 3.

## 6. Mistakes already made here

- **Reanimated's `entering` for content.** When the page redrew at the wrong moment, or the app opened with Reduce Motion on, the entrance was dropped and titles, answers and pictures stayed invisible. Use style animations (`animationName` with `animationFillMode: 'backwards'`): the view's own style is the finished page, so a dropped animation costs nothing.
- **Reacting to every keystroke.** The character jumped on each letter. Wait 350 ms.
- **Saving a number while a ruler settles into place by itself.** Only save while the person is dragging.
- **A hint that changes the height of its card.** The next ruler moved under the finger. Reserve the space.
- **A note that shows for a split second** pushed the page down on every tap. Wait two seconds before showing it.
- **Android's own shadow on a card that fades.** It shows through as a grey box. Use `boxShadow`.
- **White stickers on white cards.** Put a coloured disc behind them.
- **Two movements at once.** If the page slides in, its contents should not slide too.

## 7. Check it

1. Record the screen and look at frames about 100 ms apart. A screenshot cannot show a bad transition.
2. Change an answer and press Continue at once, ten times. Nothing may be missing afterwards.
3. Turn on Reduce Motion, close the app fully and open it again: the page appears complete, with nothing moving.
4. Check dark mode, the keyboard open, a 320 pt wide phone, and the largest text size.
5. Use a screen reader: the title reads as one heading, and the ruler can be raised and lowered.
