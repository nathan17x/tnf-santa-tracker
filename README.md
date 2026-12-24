# Santa Tracker

A full-screen, 16:9 Santa tracker for broadcast, styled after NORAD Tracks Santa.
Runs on one machine; any browser on the local network can open it.

## Run

    docker compose up -d --build

Open http://localhost:2525 (or http://<this machine's IP>:2525 from another client).
The container restarts by itself after a crash or when Docker starts, unless you stop it.
For it to come back after a reboot, Docker Desktop must be set to start at login.

    docker compose logs -f       # watch the log
    docker compose restart       # after editing config.json
    docker compose up -d --build # after changing code
    docker compose stop          # stop until started again

Use another port with `HOST_PORT=9000 docker compose up -d`; `port` in `config.json` only
applies without Docker. To run without Docker: `npm install`, then `npm start`.

## Demo or live data

There are two sources:

- `"demo"`: a made-up 75 minute trip that loops continuously. Set `"showDemoBadge": true` to tag it on screen.
- `"norad"`: NORAD's public route feed.

Switch between them at http://localhost:2525/admin. Every open screen follows within a few
seconds, and the choice survives restarts. It overrides `source` in `config.json`, which only sets
the starting value. The page has no login, so anyone on the network can use it.

Both sources use the same format and the same code. If NORAD's feed drops out, the
last good data stays on screen and nothing about the fault is shown on air; check
`docker compose logs` for `[feed]` messages.

## On air

- Press `f` for full screen. The mouse pointer hides itself.
- `1` follows the sleigh, `2` shows the whole globe, `3` switches between them automatically (default).
- Lock a client to one shot with `?view=follow` or `?view=globe`.
- Text sits inside the 90% title-safe area. Output is designed for 1920x1080.
- Keep the page visible: browsers pause animation in hidden tabs.

The logo is `public/img/logo.png`. The credit under the title shows with both sources; set `"credit": ""` to hide it.
The camera pulls out to the globe for `globeSeconds` each time Santa reaches a city, then returns to him.
Once he is home it alternates between `followSeconds` close up and `globeSeconds` on the globe.
`config.json` also sets the title, credit line, badge and port.
`?skip=600` jumps ahead 600 seconds, for rehearsing with demo data only.

The speedometer shows Santa's speed worked out from the route positions. The dial
runs to 30,000 mph, which suits NORAD's route; the demo route flies faster than that.

## Imagery

NASA Blue Marble. The close-up tiles come from NASA GIBS the first time Santa passes
an area and are kept in `.cache/`. Without internet the built-in base map is used.
Borders and cities: Natural Earth. Typefaces: Figtree, and VT323 for the title.
