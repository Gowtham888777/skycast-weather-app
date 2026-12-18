# SkyCast — Weather App

A dependency-free weather app that fetches live data from public APIs and shows
current conditions for any searched location, plus hourly and 5-day forecasts.

## Run it

Open `index.html` in a modern browser. No build step, no server, and no API keys
are required. An internet connection is needed for the live weather data.

> **Preview note:** if you open the file inside an embedded preview pane that
> applies a strict Content-Security-Policy (blocking external `fetch`), the app
> will show a network error banner. Open it in a regular browser tab, or serve
> the folder locally with `python -m http.server` and visit
> `http://localhost:8000/`.

## APIs used

| Purpose | API | Key needed |
| ------- | --- | ---------- |
| City search (geocoding) | `https://geocoding-api.open-meteo.com/v1/search` | No |
| Current + hourly + daily weather | `https://api.open-meteo.com/v1/forecast` | No |
| Reverse geocoding for "My location" | `https://api.bigdatacloud.net/data/reverse-geocode-client` | No |

Weather data comes from [Open-Meteo](https://open-meteo.com/).

## Features

- **Search with autocomplete** — debounced suggestions with flags, region and
  country. Full keyboard support (`↑` / `↓` to highlight, `Enter` to choose,
  `Esc` to close).
- **Current conditions hero** — place, local time, temperature, condition text,
  "feels like", and today's high / low / rain chance. The background theme
  changes with the weather condition and day/night.
- **Detail tiles** — feels like, humidity, wind speed + direction, wind gusts,
  precipitation, cloud cover, pressure, and max UV index with a risk label.
- **Next 24 hours** — horizontally scrollable strip with temperature, weather
  icon, and precipitation probability.
- **5-day forecast** — daily icon, low/high temperatures with range bars scaled
  to the week's min and max, and rain chance.
- **°C / °F toggle** — converts temperatures and switches wind between km/h and
  mph. Saved to `localStorage`.
- **My location** — uses the browser Geolocation API, then reverse geocodes the
  coordinates to a place name.
- **Recent searches** — the last 5 viewed places appear as quick-pick chips and
  the most recent place loads on your next visit (`localStorage`).
- **Error handling** — friendly banners for network failures, timeouts, no
  search results, and denied geolocation, with a **Try again** action where it
  makes sense.
- **Async hygiene** — each request has a 15 s timeout, and superseded searches
  or location loads are cancelled with `AbortController` so stale responses can
  never overwrite newer ones.
- Responsive glass-style layout, accessible labels/live regions, reduced-motion
  support.

## How it works

1. `index.html` lays out the header, search box, status/error banners, loader,
   hero, details, hourly strip, and daily list.
2. On submit, `searchAndLoad()` geocodes the query and takes the best match.
3. `loadWeather()` requests `current`, `hourly`, and `daily` fields from
   Open-Meteo in a single call with `timezone=auto`.
4. `renderWeather()` updates the hero, tiles, hourly and daily sections, and
   sets `body[data-theme]` (e.g. `rain-day`, `clear-night`) to drive the sky
   gradient in CSS.
5. WMO weather codes are mapped to labels, icons, and theme groups in `app.js`.

## Files

- `index.html` — structure and templates
- `styles.css` — themes, glass cards, layout, responsive rules
- `app.js` — API calls, state, rendering, events
