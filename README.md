# APEX 26

A 3D single-seater racing game with 2026-style cars, five real circuits and live weather. It runs offline, as a Windows app or in a browser.

## Play

There are three ways to play. All of them work without internet.

**Windows app:** run `release/APEX 26 Setup.exe`. The installer is too big for this repository, so make it first with `npm install` and `npm run dist:win`. It installs for the current user, adds a desktop shortcut, and can be removed from Windows Settings > Apps. Needs 64-bit Windows 10 or 11.
The installer is not code-signed, so Windows may say "Windows protected your PC". Choose **More info**, then **Run anyway**. A paid signing certificate removes that warning.

**Browser:** double-click `APEX 26.html`. That one file is the whole game. Use a recent Chrome or Edge.

**Phone or tablet:** open the website version and tap a driving level. On Android it goes full screen and sideways by itself, and **Install app** in the menu puts it with your other apps. On an iPhone, tap **Share**, then **Add to Home Screen**, and open it from the new icon. After the first visit it also opens without internet.

Each version keeps its own settings and lap records. To give the game to someone, send them either file.

The first start takes about 10 seconds while the graphics card prepares. Later starts are faster.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Throttle, brake, steer | Arrow keys or WASD | Right trigger, left trigger, left stick |
| Boost (battery power) | Space | A |
| Straight mode (when set to Manual) | X | X |
| Change gear (when set to Manual) | Q, E | LB, RB |
| Camera | C | Y |
| Look back | B | Right stick press |
| Pit stop, then 1-5 to choose the tyre | P | D-pad down |
| Telemetry, then , and . for pages | T | D-pad up |
| Back to the track | R | Back |
| Racing line, full screen, hide display | L, F, H | |
| Pause | Esc | Start |

In the Windows app, F11 or Alt+Enter also switches full screen.

### Phones and tablets

| Control | What it does |
| --- | --- |
| Left thumb, anywhere on the left | Slide sideways to steer |
| Gas, Brake | Hold. Roll your thumb across to swap between them |
| Boost, above Gas | Roll your thumb up from Gas |
| Pit, Reset, View, Pause | Along the top right. After Pit, tap the tyre you want |

Gears change by themselves. Options > Touch controls has automatic acceleration, left and right steering buttons, sensitivity and full screen. Options > Picture and sound has **Zoom with speed**, which is off on phones.

## Driving levels

| Level | What the car does for you |
| --- | --- |
| Easy | Brakes for corners and does most of the steering |
| Normal | Helps you hold the corner and stops you turning past the grip of the tyres. You brake |
| Real | No racing line, manual gears (automatic on phones). On keys or a touch screen some help stays on, because a key cannot be half pressed. A gamepad gets none |

Each part can be changed in Options > Driving help. If corners feel hard, set **Steering help** to Strong or turn on **Brake help**.

## If it runs slowly

Options > Picture and sound > Graphics. The game also lowers its resolution by itself to stay smooth.

## Change it

```
npm install
npm run dev      # live version at http://localhost:5180
npm run build    # writes "APEX 26.html"
npm test         # circuits, physics and damaged save files
npm run soak -- all 0/6   # whole races in every weather, part 1 of 6
npx electron tests/phone.cjs   # plays the built website as a phone, with real touch input
npm run app      # opens the Windows app without installing it
npm run dist:win # writes "release/APEX 26 Setup.exe"
node tests/app.mjs        # drives the built app: race, quit, saved progress
```

- `src/physics`: tyres, aero, hybrid system, computer drivers
- `src/game`: race rules, pit stops, cameras, input
- `src/render`: car model, scenery, rain, spray, sky, picture effects
- `src/data`: circuits and teams
- `src/ui`: menus and race display
- `web`: icons, install details and the offline helper for the website
- `app`: the Windows app window and icon

See `CREDITS.md` for the third-party parts.
