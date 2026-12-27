# Seasons (festive app icon and widget)

Code: `apps/mobile/src/features/seasons`. Migration 00012 adds one feature flag per season, all off.

| Season | Flag | Countries |
|---|---|---|
| New Year | `season.new_year` | all |
| Christmas | `season.christmas` | all |
| Valentine's | `season.valentines` | all |
| Ramadan | `season.ramadan` | all |
| Eid | `season.eid` | all |
| Easter | `season.easter` | all |
| Independence Day | `season.independence` | Nigeria |

## Turn a season on or off
`PATCH /admin/flags/season.christmas` with `{"enabled": true}` or `false` (role `admin`, see
[feature-flags.md](feature-flags.md)). No app update is needed. If several are on, the first in `seasons.json` wins.
The app asks for flags again after 5 minutes. The widget changes the next time the app runs.

## What the app does
- **Widget**: takes the season's colour and Rodo's outfit by itself.
- **App icon**: Home offers the festive icon, and Profile > App icon has it too. It changes only on a tap: iOS shows a
  message on every change, and Apple expects icon changes to be the person's choice. When the season ends, the app puts
  the everyday icon back the next time it opens.

## What can change without a store release
| Change | How |
|---|---|
| Which season is on, and where | Feature flag |
| Widget artwork, colours and layout; a new widget-only season | Over-the-air update (`eas update --channel production`) |
| A new **app icon** | Store release only. iOS and Android read icons from the installed app and cannot download one |

Each EAS build profile has an update channel of the same name. Only builds made with EAS after the project was linked can
receive updates.

## Add a season
1. Add it to `seasons.json`.
2. Add `assets/images/seasons/<id>.png` (1024, no transparency), `<id>-foreground.png` (1024, transparent, art inside the
   middle 60%) and `assets/images/widget/<id>.png` (360, transparent).
3. List them in `icons.ts` and `widget/art.ts`.
4. Create the flag `season.<id>`.

Android leaves the app when its icon changes, so the card and the App icon screen say so first, and the change back at
the end of a season waits until the person leaves the app.
