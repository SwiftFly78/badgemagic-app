# Badge Magic

Write, draw and animate for your LED name badge, right in the browser.

**[Open the app](https://swiftfly78.github.io/badgemagic-app/)** · nothing to install, no account, works offline

<p>
  <img src="public/screenshots/phone-designs.png" width="24%" alt="List of designs, each one shown as a small badge" />
  <img src="public/screenshots/phone-design.png" width="24%" alt="A design with its text, font and movement" />
  <img src="public/screenshots/phone-draw.png" width="24%" alt="The editor with a frame of an animation" />
</p>

## What it can do

- **Write** in five fonts, with pictures between the letters, on one or two lines. Emoji and scripts such as Hindi or
  Bengali are drawn with the fonts of your device.
- **Draw** light by light: pencil, shapes, fill, text and selections, with copy and paste between designs, undo, zoom
  and keyboard shortcuts. Drawings can be wider than the badge.
- **Animate** frame by frame, start from one of 25 finished animations, or import a GIF or photo.
- **See it first.** The preview moves with the same steps as the badge.
- **Send** up to eight messages by Bluetooth or USB cable.
- **Share** a design as a link, QR code, file or GIF. Files of the older Badge Magic apps can be opened too.
- **Look after the badge:** battery, brightness, name, live view and updates, if it has the
  [open firmware](https://github.com/fossasia/badgemagic-firmware).

The app speaks English, German, Italian, Russian, Hindi and Bengali. Native speakers have not checked the translations
yet, corrections are welcome.

## Where it works

You can design in every current browser. Sending depends on what the browser is allowed to do:

| Device                | Browser                           | Bluetooth                                                           | USB cable                    |
| --------------------- | --------------------------------- | ------------------------------------------------------------------- | ---------------------------- |
| Windows, Mac, ChromeOS | Chrome, Edge                      | yes                                                                 | yes                          |
| Linux                 | Chrome, Chromium                  | after switching on `chrome://flags/#enable-web-bluetooth`           | after adding a udev rule     |
| Android               | Chrome, Edge, Samsung Internet    | yes                                                                 | no                           |
| iPhone, iPad          | [Bluefy](https://bluefy.app/)     | yes                                                                 | no                           |
| any                   | Firefox, Safari                   | no                                                                  | no                           |

The app says what to do when something is missing, and shows the udev rule when it is needed.

On Linux it can happen that the browser finds the badge but never finishes connecting, because the first answer of the
badge arrives damaged and gets dropped. A script helps, it needs no root. Keep it running and connect the badge in the
browser as usual, it takes about 15 seconds:

```sh
python3 tools/linux-bluetooth.py
```

It is made for badges with 44 × 11 lights that are sold as "LED name badge" with Bluetooth or USB.

## Your data

Designs are stored in your browser and nowhere else. There is no server, no tracking and no advertising. A shared link
contains the whole design, so nothing has to be uploaded. Only the firmware is loaded from GitHub, when you ask for an
update.

## Development

You need [Node.js](https://nodejs.org/) 22 or newer and [pnpm](https://pnpm.io/).

```sh
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # unit tests
pnpm e2e        # browser tests with a simulated badge
pnpm lint
pnpm build      # writes dist/, which runs in any folder of any web server
```

`pnpm e2e` uses `/usr/bin/chromium`, or the browser from `pnpm exec playwright install chromium`. With `BROWSERS=all`
it also runs in Firefox and WebKit.

| Folder         | Content                                                                     |
| -------------- | --------------------------------------------------------------------------- |
| `src/core`     | pictures, fonts, animations, the format of the badge, import and export     |
| `src/device`   | Bluetooth, USB, firmware updates and the simulated badge                    |
| `src/storage`  | designs with undo and redo, settings                                        |
| `src/platform` | everything that talks to the browser: clipboard, files, camera, installation |
| `src/i18n`     | texts in six languages                                                      |
| `src/ui`       | pages, editor and design system                                             |
| `e2e`          | browser tests                                                               |
| `tools`        | a helper for Bluetooth on Linux, generators for fonts, animations and icons |

### Publish your own copy

1. Fork this repository and allow workflows in the tab "Actions".
2. Choose "GitHub Actions" as the source in "Settings → Pages".
3. Push to the default branch. The workflow tests the app and publishes it.

## Credits

This is a fork of [Badge Magic](https://github.com/fossasia/badgemagic-app) by FOSSASIA, rewritten as a web app. It is
independent of FOSSASIA. The original app for Android, iOS and desktop is in their repository and in the history of
this one.

The format of the badge was first described by [Nilhcem](https://github.com/Nilhcem). Several animations and the bold
font come from the original app, the other fonts of the badge from the X11 collection "misc-fixed" (public domain). The
interface uses [Rubik](https://github.com/googlefonts/rubik) and [Lucide](https://lucide.dev/) icons.

## License

Badge Magic is free software under the [GNU Affero General Public License, version 3](LICENSE). Whoever publishes a
changed version, also just as a website, has to offer its source code under the same license.

Parts that come from the original app and the open firmware by FOSSASIA, such as several animations, the bold font and
the steps of the preview, stay under the [Apache License 2.0](LICENSES/Apache-2.0.txt).
