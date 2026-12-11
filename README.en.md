# dsh-netease-lyrics

[中文](README.md) · **English**

Shows the cover, title, artist, playback controls, and synchronized NetEase Music lyrics in the center of the DeepSeek Harness bottom bar.

Track details appear on the left, followed by previous, play or pause, next, and heart. The right side shows the current lyric in larger type. Hover over truncated text to read it in full. Hover over the cover, title, or artist and drag the six-dot handle next to the cover to move the entire player horizontally. Its position is saved when you release it.

Hover over the cover, title, or artist and click the share icon next to the title to copy the title, artist, and NetEase Music song link.

## Requirements

- macOS — both the lyrics and the playback state come from the system's Now Playing information.
- The NetEase Music desktop app, as the current media source.
- `media-control` from Homebrew: `brew install media-control`.
- DeepSeek Harness 0.2.2-rc.5 or newer.

The heart reads and clicks "Like Song / Unlike" in NetEase Music's **Controls** menu, so DeepSeek Harness needs permission under System Settings → Privacy & Security → Accessibility. Without it the lyrics and the track buttons still work; the heart reports that it needs the permission.

## Install

Follow dsh-market updates (recommended):

```sh
dsh plugin --profile <profile> add https://github.com/16bh/dsh-netease-lyrics/releases/latest/download/dsh-netease-lyrics.tgz
```

Pin an exact version:

```sh
dsh plugin --profile <profile> add github:16bh/dsh-netease-lyrics#v0.1.0
```

From a local checkout (`link:`, picks up edits immediately):

```sh
git clone https://github.com/16bh/dsh-netease-lyrics.git
dsh plugin --profile <profile> add link:$PWD/dsh-netease-lyrics
```

The host half registers its route at startup, so restart DSH once after installing; the browser half is picked up on page reload.

## How a lyric is chosen

The host half reads the system's Now Playing information through `media-control stream`. When the source is NetEase Music (`com.netease.163music`) it takes the title, artist, album, duration and playback position.

The browser half asks the plugin's own route (`/dsh-netease-lyrics/api/playback`) once every 1.5 seconds for the current track and its lyric lines, then uses the playback position to show the current lyric. Cover art is loaded separately from macOS playback metadata when the track changes.

The lyric sheet is looked up by title and artist, disambiguated by duration (within four seconds) and album. When two candidates are equally close, no lyric is shown rather than the wrong one. The result is cached while the track stays the same.

## Buttons

- Previous / play / pause / next are sent to NetEase Music through `media-control`, after confirming the track has not changed, so a command never lands on a song that is already gone.
- The heart runs `heart.js` through `osascript` (JavaScript for Automation), reads whether the **Controls** menu says "Like Song" or "Unlike", and clicks it.
- Every request carries `x-dsh-netease-lyrics: 1` and passes the host connection service's owner check, so nothing outside the page can read the playback data.

## Implementation notes

- `index.js` is the host half: it consumes the NDJSON stream from `media-control stream`, caches lyrics, and serves the route above.
- `client.js` is the browser half: it registers into the `shell.overlay` slot and uses `createPortal` to place the lyrics and controls in the middle column of the bottom bar (`[data-shell-bottom]`).
- `heart.js` is the accessibility script, kept separate because `osascript` runs it outside Node.
- No build step and no runtime dependencies. Colours come from the host's `--dsw-*` tokens, so light and dark both follow the host.

## License

MIT
