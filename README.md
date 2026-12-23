# Santa Tracker

A full-screen, 16:9 Santa tracker for broadcast, styled after NORAD Tracks Santa.
Runs on one machine; any browser on the local network can open it.

## Run

    npm install
    npm start

Open http://localhost:8080 (or http://<this machine's IP>:8080 from another client).

## Demo or live data

`config.json` sets `"source"`:

- `"demo"`: a made-up 75 minute trip that loops continuously. Set `"showDemoBadge": true` to tag it on screen.
- `"norad"`: NORAD's public route feed.

Restart after changing it, or override once with `SOURCE=norad npm start`.

Both sources use the same format and the same code. If NORAD's feed drops out, the
last good data stays on screen and nothing about the fault is shown on air; check
the terminal for `[feed]` messages.

## On air

- Press `f` for full screen. The mouse pointer hides itself.
- `1` follows the sleigh, `2` shows the whole globe, `3` alternates between them (default).
- Lock a client to one shot with `?view=follow` or `?view=globe`.
- Text sits inside the 90% title-safe area. Output is designed for 1920x1080.
- Keep the page visible: browsers pause animation in hidden tabs.

The logo is `public/img/logo.png`. The credit under the title shows with both sources; set `"credit": ""` to hide it.
`config.json` also sets the title, credit line, badge, port and shot lengths.
`?skip=600` jumps ahead 600 seconds, for rehearsing with demo data only.

## Imagery

NASA Blue Marble. The close-up tiles come from NASA GIBS the first time Santa passes
an area and are kept in `.cache/`. Without internet the built-in base map is used.
Borders: Natural Earth. Typefaces: Figtree, and VT323 for the title.
