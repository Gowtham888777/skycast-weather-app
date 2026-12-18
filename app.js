(function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Configuration
   * ------------------------------------------------------------------ */

  const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
  const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
  const REVERSE_URL = "https://api.bigdatacloud.net/data/reverse-geocode-client";

  const CURRENT_FIELDS = [
    "temperature_2m",
    "relative_humidity_2m",
    "apparent_temperature",
    "is_day",
    "precipitation",
    "weather_code",
    "cloud_cover",
    "pressure_msl",
    "wind_speed_10m",
    "wind_direction_10m",
    "wind_gusts_10m"
  ].join(",");

  const HOURLY_FIELDS = [
    "temperature_2m",
    "weather_code",
    "precipitation_probability"
  ].join(",");

  const DAILY_FIELDS = [
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "sunrise",
    "sunset",
    "uv_index_max",
    "precipitation_probability_max"
  ].join(",");

  const DEFAULT_PLACE = {
    name: "Chennai",
    admin1: "Tamil Nadu",
    country: "India",
    country_code: "IN",
    latitude: 13.0878,
    longitude: 80.2785
  };

  const STORAGE_KEYS = {
    unit: "skycast.unit",
    recent: "skycast.recent"
  };

  const REQUEST_TIMEOUT_MS = 15000;

  /* ------------------------------------------------------------------ *
   * WMO weather code reference
   * https://open-meteo.com/en/docs
   * ------------------------------------------------------------------ */

  const WMO = {
    0: { label: "Clear sky", group: "clear" },
    1: { label: "Mainly clear", group: "partly" },
    2: { label: "Partly cloudy", group: "partly" },
    3: { label: "Overcast", group: "cloudy" },
    45: { label: "Fog", group: "fog" },
    48: { label: "Depositing rime fog", group: "fog" },
    51: { label: "Light drizzle", group: "drizzle" },
    53: { label: "Moderate drizzle", group: "drizzle" },
    55: { label: "Dense drizzle", group: "drizzle" },
    56: { label: "Light freezing drizzle", group: "drizzle" },
    57: { label: "Dense freezing drizzle", group: "drizzle" },
    61: { label: "Slight rain", group: "rain" },
    63: { label: "Moderate rain", group: "rain" },
    65: { label: "Heavy rain", group: "rain" },
    66: { label: "Light freezing rain", group: "rain" },
    67: { label: "Heavy freezing rain", group: "rain" },
    71: { label: "Slight snow", group: "snow" },
    73: { label: "Moderate snow", group: "snow" },
    75: { label: "Heavy snow", group: "snow" },
    77: { label: "Snow grains", group: "snow" },
    80: { label: "Slight rain showers", group: "showers" },
    81: { label: "Moderate rain showers", group: "showers" },
    82: { label: "Violent rain showers", group: "showers" },
    85: { label: "Slight snow showers", group: "snow" },
    86: { label: "Heavy snow showers", group: "snow" },
    95: { label: "Thunderstorm", group: "storm" },
    96: { label: "Thunderstorm with slight hail", group: "storm" },
    99: { label: "Thunderstorm with heavy hail", group: "storm" }
  };

  function wmo(code) {
    return WMO[code] || { label: "Unknown conditions", group: "cloudy" };
  }

  function iconFor(code, isDay) {
    const group = wmo(code).group;
    switch (group) {
      case "clear":
        return isDay ? "☀️" : "🌙";
      case "partly":
        if (!isDay) return "☁️";
        return code === 1 ? "🌤️" : "⛅";
      case "cloudy":
        return "☁️";
      case "fog":
        return "🌫️";
      case "drizzle":
        return "🌦️";
      case "rain":
        return "🌧️";
      case "showers":
        return "🌦️";
      case "snow":
        return "🌨️";
      case "storm":
        return "⛈️";
      default:
        return "☁️";
    }
  }

  function themeFor(code, isDay) {
    const group = wmo(code).group;
    const suffix = isDay ? "day" : "night";
    switch (group) {
      case "clear":
        return "clear-" + suffix;
      case "partly":
      case "cloudy":
        return "cloudy-" + suffix;
      case "fog":
        return "fog-" + suffix;
      case "drizzle":
      case "rain":
      case "showers":
        return "rain-" + suffix;
      case "snow":
        return "snow-" + suffix;
      case "storm":
        return "storm-" + suffix;
      default:
        return "cloudy-" + suffix;
    }
  }

  /* ------------------------------------------------------------------ *
   * DOM
   * ------------------------------------------------------------------ */

  const byId = (id) => document.getElementById(id);

  const els = {
    searchForm: byId("searchForm"),
    searchBox: byId("searchBox"),
    searchInput: byId("searchInput"),
    suggestions: byId("suggestions"),
    recentRow: byId("recentRow"),
    recentChips: byId("recentChips"),

    statusBar: byId("statusBar"),
    errorBanner: byId("errorBanner"),
    errorText: byId("errorText"),
    retryBtn: byId("retryBtn"),

    loader: byId("loader"),
    loaderText: byId("loaderText"),
    weather: byId("weather"),

    geoBtn: byId("geoBtn"),
    unitBtns: Array.from(document.querySelectorAll(".unit-btn")),

    placeName: byId("placeName"),
    placeFlag: byId("placeFlag"),
    placeMeta: byId("placeMeta"),
    heroTemp: byId("heroTemp"),
    heroCondition: byId("heroCondition"),
    heroFeels: byId("heroFeels"),
    heroSummary: byId("heroSummary"),
    heroIcon: byId("heroIcon"),
    heroUpdated: byId("heroUpdated"),

    dFeels: byId("dFeels"),
    dHumidity: byId("dHumidity"),
    dWind: byId("dWind"),
    dWindDir: byId("dWindDir"),
    dGusts: byId("dGusts"),
    dPrecip: byId("dPrecip"),
    dCloud: byId("dCloud"),
    dPressure: byId("dPressure"),
    dUv: byId("dUv"),
    dUvNote: byId("dUvNote"),

    hourlyList: byId("hourlyList"),
    dailyList: byId("dailyList")
  };

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */

  const state = {
    unit: "c",
    place: null,
    weather: null,
    lastPlace: null,
    recent: [],
    suggestions: [],
    activeIndex: -1,
    weatherSeq: 0,
    weatherController: null,
    searchController: null,
    suggestController: null,
    retryFn: null
  };

  let suggestTimer = null;

  /* ------------------------------------------------------------------ *
   * Small utilities
   * ------------------------------------------------------------------ */

  function isNum(v) {
    return typeof v === "number" && isFinite(v);
  }

  function convertTemp(celsius) {
    return state.unit === "f" ? (celsius * 9) / 5 + 32 : celsius;
  }

  function formatTemp(celsius) {
    if (!isNum(celsius)) return "—";
    return Math.round(convertTemp(celsius)) + "°";
  }

  function formatTempWithUnit(celsius) {
    if (!isNum(celsius)) return "—";
    return Math.round(convertTemp(celsius)) + (state.unit === "f" ? "°F" : "°C");
  }

  function windValue(kmh) {
    if (!isNum(kmh)) return NaN;
    return state.unit === "f" ? kmh * 0.621371 : kmh;
  }

  function windUnit() {
    return state.unit === "f" ? "mph" : "km/h";
  }

  function countryCodeText(countryCode) {
    if (!countryCode || typeof countryCode !== "string") return "";
    const code = countryCode.trim().toUpperCase();
    return /^[A-Z]{2}$/.test(code) ? code : "";
  }

  function compass(deg) {
    if (!isNum(deg)) return "";
    const dirs = [
      "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
      "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"
    ];
    const idx = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
    return dirs[idx];
  }

  function uvLevel(uv) {
    if (uv < 3) return "Low";
    if (uv < 6) return "Moderate";
    if (uv < 8) return "High";
    if (uv < 11) return "Very high";
    return "Extreme";
  }

  function formatLocalClock(iso) {
    // iso looks like "2026-12-18T14:30" in the location's local time
    if (!iso || iso.length < 16) return "—";
    const hh = parseInt(iso.slice(11, 13), 10);
    const mm = iso.slice(14, 16);
    const period = hh >= 12 ? "PM" : "AM";
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return h12 + ":" + mm + " " + period;
  }

  function formatLocalDate(iso) {
    if (!iso || iso.length < 10) return "";
    const parts = iso.slice(0, 10).split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2], 12);
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric"
    });
  }

  function formatHourLabel(iso, isNow) {
    if (isNow) return "Now";
    const hh = parseInt(iso.slice(11, 13), 10);
    if (hh === 0) return "12 AM";
    if (hh === 12) return "12 PM";
    return (hh > 12 ? hh - 12 : hh) + (hh >= 12 ? " PM" : " AM");
  }

  function dayLabel(dateStr, index) {
    if (index === 0) return "Today";
    if (index === 1) return "Tomorrow";
    const d = new Date(dateStr + "T12:00:00");
    return d.toLocaleDateString("en-US", { weekday: "short" });
  }

  /* ------------------------------------------------------------------ *
   * Networking with timeout + cancellation
   * ------------------------------------------------------------------ */

  async function requestJson(url, externalSignal) {
    const controller = new AbortController();
    let timedOut = false;

    const timer = window.setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    const onAbort = function () {
      controller.abort();
    };

    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", onAbort, { once: true });
      }
    }

    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(
          "The weather service responded with an error (" + res.status + ")."
        );
      }
      return await res.json();
    } catch (err) {
      if (err && err.name === "AbortError") {
        if (timedOut) {
          throw new Error(
            "The request timed out. Check your connection and try again."
          );
        }
        throw err;
      }
      if (err instanceof TypeError) {
        throw new Error(
          "Network error — unable to reach the weather service. Check your internet connection."
        );
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onAbort);
      }
    }
  }

  async function geocode(query, signal, count) {
    const url =
      GEO_URL +
      "?name=" +
      encodeURIComponent(query) +
      "&count=" +
      (count || 6) +
      "&language=en&format=json";
    const data = await requestJson(url, signal);
    return Array.isArray(data.results) ? data.results : [];
  }

  /* ------------------------------------------------------------------ *
   * Banner helpers
   * ------------------------------------------------------------------ */

  function showStatus(text) {
    els.statusBar.textContent = text;
    els.statusBar.hidden = false;
  }

  function hideStatus() {
    els.statusBar.hidden = true;
    els.statusBar.textContent = "";
  }

  function showError(message, retryFn) {
    els.errorText.textContent = message;
    state.retryFn = typeof retryFn === "function" ? retryFn : null;
    els.retryBtn.hidden = !state.retryFn;
    els.errorBanner.hidden = false;
  }

  function hideError() {
    els.errorBanner.hidden = true;
    state.retryFn = null;
  }

  function setLoading(on, placeName) {
    els.loader.hidden = !on;
    els.loaderText.textContent = placeName
      ? "Loading weather for " + placeName + "…"
      : "Fetching the latest weather…";
    if (on) {
      els.weather.hidden = true;
      els.weather.setAttribute("aria-busy", "true");
    } else {
      els.weather.removeAttribute("aria-busy");
    }
  }

  /* ------------------------------------------------------------------ *
   * Suggestions
   * ------------------------------------------------------------------ */

  function closeSuggestions() {
    els.suggestions.hidden = true;
    els.suggestions.replaceChildren();
    els.searchInput.setAttribute("aria-expanded", "false");
    els.searchInput.removeAttribute("aria-activedescendant");
    state.suggestions = [];
    state.activeIndex = -1;
  }

  function renderSuggestions() {
    const list = state.suggestions;
    state.activeIndex = -1;

    if (!list.length) {
      const li = document.createElement("li");
      li.className = "suggestion suggestion-empty";
      li.textContent = "No matching places found";
      els.suggestions.replaceChildren(li);
      els.suggestions.hidden = false;
      els.searchInput.setAttribute("aria-expanded", "true");
      return;
    }

    const frag = document.createDocumentFragment();

    list.forEach(function (item, idx) {
      const li = document.createElement("li");
      li.className = "suggestion";
      li.id = "suggestion-" + idx;
      li.setAttribute("role", "option");
      li.dataset.index = String(idx);

      const flag = document.createElement("span");
      flag.className = "suggestion-flag";
      flag.setAttribute("aria-hidden", "true");
      flag.textContent = countryCodeText(item.country_code) || "🌐";

      const main = document.createElement("span");
      main.className = "suggestion-main";

      const strong = document.createElement("strong");
      strong.textContent = item.name || "Unknown place";

      const small = document.createElement("small");
      small.textContent = [item.admin1, item.country]
        .filter(Boolean)
        .join(", ");

      main.append(strong, small);
      li.append(flag, main);
      frag.appendChild(li);
    });

    els.suggestions.replaceChildren(frag);
    els.suggestions.hidden = false;
    els.searchInput.setAttribute("aria-expanded", "true");
  }

  function setActiveSuggestion(next) {
    const items = els.suggestions.querySelectorAll(".suggestion[data-index]");
    if (!items.length) {
      state.activeIndex = -1;
      return;
    }
    state.activeIndex = ((next % items.length) + items.length) % items.length;
    items.forEach(function (item, i) {
      item.classList.toggle("active", i === state.activeIndex);
    });
    const active = items[state.activeIndex];
    els.searchInput.setAttribute(
      "aria-activedescendant",
      active.id
    );
    active.scrollIntoView({ block: "nearest" });
  }

  async function fetchSuggestions(query) {
    if (state.suggestController) state.suggestController.abort();
    state.suggestController = new AbortController();
    const signal = state.suggestController.signal;

    try {
      const results = await geocode(query, signal, 6);
      if (signal.aborted) return;
      state.suggestions = results;
      renderSuggestions();
    } catch (err) {
      if (err && err.name === "AbortError") return;
      closeSuggestions();
    }
  }

  /* ------------------------------------------------------------------ *
   * Recent searches
   * ------------------------------------------------------------------ */

  function loadRecent() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.recent);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        state.recent = parsed.filter(function (p) {
          return (
            p &&
            typeof p.name === "string" &&
            isNum(p.latitude) &&
            isNum(p.longitude)
          );
        }).slice(0, 5);
      }
    } catch (_err) {
      state.recent = [];
    }
  }

  function rememberRecent(place) {
    const entry = {
      name: place.name,
      admin1: place.admin1 || "",
      country: place.country || "",
      country_code: place.country_code || "",
      latitude: place.latitude,
      longitude: place.longitude
    };

    const next = [entry].concat(
      state.recent.filter(function (r) {
        return !(
          r.name === entry.name &&
          r.latitude === entry.latitude &&
          r.longitude === entry.longitude
        );
      })
    ).slice(0, 5);

    state.recent = next;
    try {
      window.localStorage.setItem(STORAGE_KEYS.recent, JSON.stringify(next));
    } catch (_err) {
      /* storage may be unavailable; keep in-memory copy */
    }
    renderRecent();
  }

  function renderRecent() {
    if (!state.recent.length) {
      els.recentRow.hidden = true;
      els.recentChips.replaceChildren();
      return;
    }

    const frag = document.createDocumentFragment();
    state.recent.forEach(function (place) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "recent-chip";
      btn.textContent = place.name;
      btn.title =
        [place.name, place.admin1, place.country].filter(Boolean).join(", ") +
        " — show weather";
      btn.addEventListener("click", function () {
        selectPlace(place);
      });
      frag.appendChild(btn);
    });

    els.recentChips.replaceChildren(frag);
    els.recentRow.hidden = false;
  }

  /* ------------------------------------------------------------------ *
   * Loading weather
   * ------------------------------------------------------------------ */

  function normalizePlace(item) {
    return {
      name: item.name,
      admin1: item.admin1 || "",
      country: item.country || "",
      country_code: item.country_code || "",
      latitude: item.latitude,
      longitude: item.longitude
    };
  }

  function selectPlace(place) {
    closeSuggestions();
    els.searchInput.value = "";
    els.searchInput.blur();
    loadWeather(normalizePlace(place));
  }

  async function loadWeather(place) {
    hideError();
    hideStatus();
    closeSuggestions();

    state.weatherSeq += 1;
    const seq = state.weatherSeq;

    if (state.weatherController) state.weatherController.abort();
    state.weatherController = new AbortController();
    const signal = state.weatherController.signal;

    state.lastPlace = place;
    setLoading(true, place.name);

    const params = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      timezone: "auto",
      current: CURRENT_FIELDS,
      hourly: HOURLY_FIELDS,
      daily: DAILY_FIELDS,
      forecast_days: "5",
      wind_speed_unit: "kmh"
    });
    const url = FORECAST_URL + "?" + params.toString();

    try {
      const data = await requestJson(url, signal);
      if (seq !== state.weatherSeq || signal.aborted) return;

      if (!data || !data.current) {
        throw new Error("The weather service returned incomplete data.");
      }

      state.weather = data;
      state.place = place;
      setLoading(false);
      renderWeather();
      rememberRecent(place);
    } catch (err) {
      if (err && err.name === "AbortError") return;
      if (seq !== state.weatherSeq) return;
      setLoading(false);
      showError(err && err.message ? err.message : "Unable to load the weather right now.", function () {
        loadWeather(place);
      });
    }
  }

  async function searchAndLoad(query) {
    hideError();
    showStatus("Searching for “" + query + "”…");

    if (state.searchController) state.searchController.abort();
    state.searchController = new AbortController();
    const signal = state.searchController.signal;

    try {
      const results = await geocode(query, signal, 5);
      if (signal.aborted) return;

      if (!results.length) {
        hideStatus();
        showError(
          "No places found for “" + query + "”. Check the spelling and try a nearby city.",
          function () {
            searchAndLoad(query);
          }
        );
        return;
      }

      hideStatus();
      await loadWeather(normalizePlace(results[0]));
    } catch (err) {
      if (err && err.name === "AbortError") return;
      hideStatus();
      showError(err && err.message ? err.message : "Something went wrong while searching.", function () {
        searchAndLoad(query);
      });
    }
  }

  function useMyLocation() {
    if (!("geolocation" in navigator)) {
      showError(
        "Geolocation is not supported by this browser. Search for a city instead.",
        null
      );
      return;
    }

    hideError();
    showStatus("Getting your location…");

    navigator.geolocation.getCurrentPosition(
      async function (pos) {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const place = {
          name: "Your location",
          admin1: "",
          country: "",
          country_code: "",
          latitude: lat,
          longitude: lon
        };

        try {
          const url =
            REVERSE_URL +
            "?latitude=" +
            encodeURIComponent(lat) +
            "&longitude=" +
            encodeURIComponent(lon) +
            "&localityLanguage=en";
          const data = await requestJson(url);
          const name = data.city || data.locality || data.principalSubdivision;
          if (name) place.name = name;
          if (
            data.principalSubdivision &&
            data.principalSubdivision !== place.name
          ) {
            place.admin1 = data.principalSubdivision;
          }
          if (data.countryName) place.country = data.countryName;
          if (data.countryCode) place.country_code = data.countryCode;
        } catch (_err) {
          /* keep the generic label if reverse geocoding fails */
        }

        hideStatus();
        loadWeather(place);
      },
      function (err) {
        hideStatus();
        let message = "Unable to get your location. Please try again.";
        if (err && err.code === 1) {
          message =
            "Location access was denied. Allow location access in your browser, or search for a city instead.";
        } else if (err && err.code === 3) {
          message =
            "Getting your location timed out. Try again or search for a city.";
        }
        showError(message, null);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  /* ------------------------------------------------------------------ *
   * Rendering: current conditions
   * ------------------------------------------------------------------ */

  function renderWeather() {
    const data = state.weather;
    const place = state.place;
    if (!data || !place || !data.current) return;

    const cur = data.current;
    const daily = data.daily || {};
    const info = wmo(cur.weather_code);
    const isDay = cur.is_day === 1 || cur.is_day === true;

    document.body.dataset.theme = themeFor(cur.weather_code, isDay);

    /* Hero */
    els.placeName.textContent = place.name;
    els.placeFlag.textContent = countryCodeText(place.country_code);

    const metaParts = [];
    if (place.admin1 && place.admin1 !== place.name) metaParts.push(place.admin1);
    if (place.country) metaParts.push(place.country);
    els.placeMeta.textContent = metaParts.join(", ");

    els.heroTemp.textContent = formatTemp(cur.temperature_2m);
    els.heroCondition.textContent = info.label;
    els.heroFeels.textContent = "Feels like " + formatTempWithUnit(cur.apparent_temperature);
    els.heroIcon.textContent = iconFor(cur.weather_code, isDay);
    els.heroUpdated.textContent =
      "Local time " + formatLocalClock(cur.time) + " · " + formatLocalDate(cur.time);

    const summaryBits = [];
    const high = daily.temperature_2m_max ? daily.temperature_2m_max[0] : null;
    const low = daily.temperature_2m_min ? daily.temperature_2m_min[0] : null;
    const pop = daily.precipitation_probability_max
      ? daily.precipitation_probability_max[0]
      : null;
    if (isNum(high)) summaryBits.push("High " + formatTemp(high));
    if (isNum(low)) summaryBits.push("Low " + formatTemp(low));
    if (isNum(pop)) summaryBits.push("Rain chance " + Math.round(pop) + "%");
    els.heroSummary.textContent = summaryBits.join(" · ");

    /* Details */
    els.dFeels.textContent = formatTempWithUnit(cur.apparent_temperature);
    els.dHumidity.textContent = Math.round(cur.relative_humidity_2m) + "%";

    const wind = windValue(cur.wind_speed_10m);
    els.dWind.textContent = isNum(wind)
      ? Math.round(wind) + " " + windUnit()
      : "—";
    els.dWindDir.textContent = isNum(cur.wind_direction_10m)
      ? "From " + compass(cur.wind_direction_10m) + " (" + Math.round(cur.wind_direction_10m) + "°)"
      : "";

    const gusts = windValue(cur.wind_gusts_10m);
    els.dGusts.textContent = isNum(gusts)
      ? Math.round(gusts) + " " + windUnit()
      : "—";

    els.dPrecip.textContent =
      (Math.round((cur.precipitation || 0) * 10) / 10).toString() + " mm";
    els.dCloud.textContent = Math.round(cur.cloud_cover) + "%";
    els.dPressure.textContent = Math.round(cur.pressure_msl) + " hPa";

    const uv = daily.uv_index_max ? daily.uv_index_max[0] : null;
    if (isNum(uv)) {
      els.dUv.textContent = (Math.round(uv * 10) / 10).toString();
      els.dUvNote.textContent = uvLevel(uv);
    } else {
      els.dUv.textContent = "—";
      els.dUvNote.textContent = "";
    }

    renderHourly(data);
    renderDaily(data);

    els.weather.hidden = false;
    els.loader.hidden = true;
    hideStatus();
  }

  /* ------------------------------------------------------------------ *
   * Rendering: hourly
   * ------------------------------------------------------------------ */

  function isDayAt(iso, daily) {
    if (!daily || !Array.isArray(daily.time)) return true;
    const datePart = iso.slice(0, 10);
    const timePart = iso.slice(11, 16);
    for (let i = 0; i < daily.time.length; i++) {
      if (daily.time[i] === datePart) {
        const sunrise = (daily.sunrise && daily.sunrise[i] || "").slice(11, 16);
        const sunset = (daily.sunset && daily.sunset[i] || "").slice(11, 16);
        if (!sunrise || !sunset) return true;
        return timePart >= sunrise && timePart <= sunset;
      }
    }
    return true;
  }

  function renderHourly(data) {
    const hourly = data.hourly || {};
    const times = hourly.time || [];
    const temps = hourly.temperature_2m || [];
    const codes = hourly.weather_code || [];
    const pops = hourly.precipitation_probability || [];

    if (!times.length) {
      els.hourlyList.replaceChildren();
      return;
    }

    const currentHourKey = (data.current.time || "").slice(0, 13) + ":00";
    let start = times.findIndex(function (t) {
      return t >= currentHourKey;
    });
    if (start === -1) start = 0;

    const frag = document.createDocumentFragment();
    const end = Math.min(times.length, start + 24);

    for (let i = start; i < end; i++) {
      const item = document.createElement("div");
      item.className = "hour-item" + (i === start ? " now" : "");

      const timeEl = document.createElement("span");
      timeEl.className = "hour-time";
      timeEl.textContent = formatHourLabel(times[i], i === start);

      const iconEl = document.createElement("span");
      iconEl.className = "hour-icon";
      iconEl.setAttribute("aria-hidden", "true");
      iconEl.textContent = iconFor(codes[i], isDayAt(times[i], data.daily));

      const tempEl = document.createElement("span");
      tempEl.className = "hour-temp";
      tempEl.textContent = formatTemp(temps[i]);

      const popEl = document.createElement("span");
      popEl.className = "hour-pop";
      const p = pops[i];
      popEl.textContent =
        isNum(p) && p > 0 ? "💧 " + Math.round(p) + "%" : "\u00a0";

      item.append(timeEl, iconEl, tempEl, popEl);
      frag.appendChild(item);
    }

    els.hourlyList.replaceChildren(frag);
  }

  /* ------------------------------------------------------------------ *
   * Rendering: daily
   * ------------------------------------------------------------------ */

  function renderDaily(data) {
    const daily = data.daily || {};
    const dates = daily.time || [];
    const codes = daily.weather_code || [];
    const highs = daily.temperature_2m_max || [];
    const lows = daily.temperature_2m_min || [];
    const pops = daily.precipitation_probability_max || [];

    if (!dates.length) {
      els.dailyList.replaceChildren();
      return;
    }

    const validLows = lows.filter(isNum);
    const validHighs = highs.filter(isNum);
    const weekMin = validLows.length ? Math.min.apply(null, validLows) : 0;
    const weekMax = validHighs.length ? Math.max.apply(null, validHighs) : 1;
    const range = weekMax - weekMin;

    const frag = document.createDocumentFragment();

    dates.forEach(function (dateStr, i) {
      const row = document.createElement("div");
      row.className = "day-row";

      const nameWrap = document.createElement("div");
      nameWrap.className = "day-name";
      const nameEl = document.createElement("strong");
      nameEl.textContent = dayLabel(dateStr, i);
      const popEl = document.createElement("span");
      popEl.className = "day-pop";
      const pop = pops[i];
      popEl.textContent = isNum(pop) && pop > 0 ? "💧 " + Math.round(pop) + "%" : "\u00a0";
      nameWrap.append(nameEl, popEl);

      const iconEl = document.createElement("span");
      iconEl.className = "day-icon";
      iconEl.setAttribute("aria-hidden", "true");
      iconEl.textContent = iconFor(codes[i], true);

      const lowEl = document.createElement("span");
      lowEl.className = "day-temp low";
      lowEl.textContent = formatTemp(lows[i]);

      const bar = document.createElement("div");
      bar.className = "day-bar";
      const fill = document.createElement("div");
      fill.className = "day-bar-fill";
      const low = lows[i];
      const high = highs[i];
      if (isNum(low) && isNum(high) && range > 0) {
        let left = ((low - weekMin) / range) * 100;
        let width = ((high - low) / range) * 100;
        if (width < 8) {
          const grow = 8 - width;
          left -= grow / 2;
          width = 8;
        }
        left = Math.max(0, Math.min(100 - width, left));
        width = Math.min(width, 100 - left);
        fill.style.left = left + "%";
        fill.style.width = width + "%";
      } else {
        fill.style.left = "0%";
        fill.style.width = "100%";
      }
      bar.appendChild(fill);

      const highEl = document.createElement("span");
      highEl.className = "day-temp high";
      highEl.textContent = formatTemp(highs[i]);

      row.append(nameWrap, iconEl, lowEl, bar, highEl);
      frag.appendChild(row);
    });

    els.dailyList.replaceChildren(frag);
  }

  /* ------------------------------------------------------------------ *
   * Units
   * ------------------------------------------------------------------ */

  function paintUnitButtons() {
    els.unitBtns.forEach(function (btn) {
      const on = btn.dataset.unit === state.unit;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
  }

  function setUnit(unit) {
    state.unit = unit === "f" ? "f" : "c";
    try {
      window.localStorage.setItem(STORAGE_KEYS.unit, state.unit);
    } catch (_err) {
      /* ignore storage failures */
    }
    paintUnitButtons();
    if (state.weather && els.loader.hidden && !els.weather.hidden) {
      renderWeather();
    }
  }

  /* ------------------------------------------------------------------ *
   * Events
   * ------------------------------------------------------------------ */

  els.searchForm.addEventListener("submit", function (e) {
    e.preventDefault();

    if (
      state.activeIndex >= 0 &&
      state.suggestions[state.activeIndex] &&
      !els.suggestions.hidden
    ) {
      selectPlace(state.suggestions[state.activeIndex]);
      return;
    }

    const query = els.searchInput.value.trim();
    if (!query) {
      els.searchInput.focus();
      return;
    }

    window.clearTimeout(suggestTimer);
    if (state.suggestController) state.suggestController.abort();
    closeSuggestions();
    searchAndLoad(query);
  });

  els.searchInput.addEventListener("input", function () {
    const query = els.searchInput.value.trim();

    window.clearTimeout(suggestTimer);

    if (state.suggestController) {
      state.suggestController.abort();
      state.suggestController = null;
    }

    if (query.length < 2) {
      closeSuggestions();
      return;
    }

    suggestTimer = window.setTimeout(function () {
      fetchSuggestions(query);
    }, 250);
  });

  els.searchInput.addEventListener("keydown", function (e) {
    const key = e.key;

    if (key === "Escape") {
      closeSuggestions();
      return;
    }

    if (key === "ArrowDown" || key === "ArrowUp") {
      if (els.suggestions.hidden) return;
      const items = els.suggestions.querySelectorAll(".suggestion[data-index]");
      if (!items.length) return;
      e.preventDefault();
      setActiveSuggestion(
        key === "ArrowDown" ? state.activeIndex + 1 : state.activeIndex - 1
      );
      return;
    }

    if (key === "Enter") {
      if (
        !els.suggestions.hidden &&
        state.activeIndex >= 0 &&
        state.suggestions[state.activeIndex]
      ) {
        e.preventDefault();
        selectPlace(state.suggestions[state.activeIndex]);
      }
    }
  });

  els.suggestions.addEventListener("mousedown", function (e) {
    // Keep focus in the input so the click handler can still fire.
    e.preventDefault();
  });

  els.suggestions.addEventListener("click", function (e) {
    const li = e.target.closest(".suggestion[data-index]");
    if (!li) return;
    const idx = Number(li.dataset.index);
    const place = state.suggestions[idx];
    if (place) selectPlace(place);
  });

  document.addEventListener("click", function (e) {
    if (!els.searchBox.contains(e.target)) {
      closeSuggestions();
    }
  });

  els.unitBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      setUnit(btn.dataset.unit);
    });
  });

  els.geoBtn.addEventListener("click", useMyLocation);

  els.retryBtn.addEventListener("click", function () {
    const fn = state.retryFn;
    hideError();
    if (fn) fn();
  });

  /* ------------------------------------------------------------------ *
   * Init
   * ------------------------------------------------------------------ */

  function init() {
    let savedUnit = null;
    try {
      savedUnit = window.localStorage.getItem(STORAGE_KEYS.unit);
    } catch (_err) {
      savedUnit = null;
    }
    state.unit = savedUnit === "f" ? "f" : "c";
    paintUnitButtons();

    loadRecent();
    renderRecent();

    const startPlace = state.recent.length
      ? normalizePlace(state.recent[0])
      : normalizePlace(DEFAULT_PLACE);
    loadWeather(startPlace);
  }

  init();
})();
