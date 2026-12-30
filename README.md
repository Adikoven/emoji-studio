# Emoji Studio

An emoji panel for Adobe Premiere Pro. Search for an emoji, double-click it, and it lands on your timeline at the playhead, already sized.

The images are bundled with the plugin, so it works offline. There is no account and no tracking.

## What it does

- **1,923 emojis in 8 styles:** Fluent 3D, Fluent Color, Fluent Flat, Noto 3D, Noto Color, Twemoji, OpenMoji, and Noto Animated (GIF, for a smaller set of emojis).
- **Search in everyday words.** Try "sad", "money", "party", a shortcode, or paste an emoji.
- **Double-click to place** at the playhead, or drag to the timeline.
- **Never overwrites your clips.** It picks a video track that is empty at the playhead. If they are all busy, the emoji goes to the project bin and the panel tells you.
- **Your defaults:** style, clip length, emoji size, target track and skin tone.
- **Favourites, recents and collections,** including your own PNG, GIF and JPG images.
- **Import emoji packs** you are licensed to use, as an extra style.

## Requirements

- Windows. The plugin uses Windows file paths and has not been made to work on macOS.
- Premiere Pro 27.0 or later.
- About 2.1 GB of disk space, because the full-size images are included.
- Adobe's free UXP Developer Tool, available in the Creative Cloud app.

## Install

1. Click **Code**, then **Download ZIP**, and extract it. You can also clone the repository. It is a large download.
2. Open Premiere Pro.
3. Open the UXP Developer Tool and turn on Developer Mode if it asks. Premiere Pro needs Developer Mode on too.
4. Choose **Add Plugin** and select `plugin/manifest.json`.
5. Load **Emoji Studio** from its row in the tool. The panel opens in Premiere Pro.

Adobe's [Premiere Pro plugin guide](https://developer.adobe.com/premiere-pro/uxp/plugins/getting-started) covers these steps in more detail. The tool's **Package** option can also turn the `plugin` folder into a `.ccx` installer.

## First use

The panel asks once where to keep the emoji images you use. Pick a folder you won't delete, because your Premiere projects link to those files. Emoji Studio creates an "Emoji Studio" folder inside it.

After that:

1. Open a sequence and move the playhead.
2. Search for an emoji.
3. Double-click it, or select it and press **Insert**.

If every video track is busy, add one with **Sequence > Add Tracks** and try again. Emoji Studio does not create tracks itself.

## How the project is laid out

| Path | Contents |
|---|---|
| `plugin/manifest.json` | Plugin details and permissions |
| `plugin/index.html`, `plugin/css` | The panel's interface |
| `plugin/js/main.js` | Panel behaviour |
| `plugin/js/search.js` | Search and everyday-word matching |
| `plugin/js/storage.js` | Settings, media folder and imports |
| `plugin/js/pak.js` | Reads images from the packed files |
| `plugin/js/premiere.js` | Importing and placing clips in Premiere Pro |
| `plugin/data` | Emoji names, keywords and image indexes |
| `plugin/assets`, `plugin/thumbs` | Packed full-size images and thumbnails |
| `plugin/licenses` | Licences for the emoji artwork and data |

It is plain JavaScript with no build step, so you can edit the files and reload the plugin.

## Licence and credits

The Emoji Studio code is released under the [MIT License](LICENSE).

The emoji artwork belongs to its creators and keeps its own licences:

| Style | Creator | Licence |
|---|---|---|
| Fluent 3D, Color, Flat | [Microsoft](https://github.com/microsoft/fluentui-emoji) | MIT |
| Noto Color, Noto 3D | [Google](https://github.com/googlefonts/noto-emoji) | Apache 2.0 / OFL 1.1 |
| Noto Animated | [Google](https://googlefonts.github.io/noto-emoji-animation/) | CC BY 4.0 |
| Twemoji | [Twitter and contributors](https://github.com/jdecked/twemoji) | CC BY 4.0 |
| OpenMoji | [OpenMoji](https://github.com/hfg-gmuend/openmoji) | CC BY-SA 4.0 |

Emoji names and keywords come from [Emojibase](https://github.com/milesj/emojibase) (MIT).

**Using Twemoji, OpenMoji or Noto Animated in a published video?** Those licences ask for credit. Ready-made credit lines are in [NOTICE.md](plugin/licenses/NOTICE.md).

Emoji Studio is an independent project. It is not affiliated with or endorsed by Adobe, Microsoft, Google, Twitter or OpenMoji.
