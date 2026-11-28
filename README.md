# SaafDay

SaafDay is a lightweight, privacy-conscious web application that helps families and communities navigate severe winter smog and urban air pollution. It combines location-specific air-quality forecasts with a household's daily routine to suggest low-emission habits, practical indoor air-quality actions, and trip emissions comparisons—clearly explaining the reasoning and trade-offs behind each choice.

> [!NOTE]
> SaafDay is an everyday planning aid, not a medical device or personal exposure monitor. Follow official local air-quality and health advisories during severe pollution episodes.

---

## Key Features

- **City-Level Air Quality & 12-Hour Forecast (`GET /api/locations`, `GET /api/air`)**: Searches cities via Open-Meteo's geocoding API and retrieves modelled US AQI, PM2.5, and hourly forecasts in local time, warning users when model data is over 3 hours old.
- **Tailored Household & Smog Action Plan (`lib/planner.js`)**: Generates three actionable recommendations (`outside`, `home`, `travel`) plus swap-in alternates tailored to US AQI severity (including severe smog guidance above AQI 200 such as draft sealing, damp-mopping, clean-room purifier placement, and N95/FFP2 masks for unavoidable trips), household context (children, air purifier, schedule flexibility), and the lowest forecast window in the next 12 hours.
- **Interactive Plan Customization (`public/js/actionCards.js`)**: Users can add actions to their day, swap to an alternate idea, or skip items, with full keyboard and screen-reader support (`aria-pressed`, `aria-label`, `aria-live` status announcements).
- **Safe Opt-In GenAI Prioritization (`POST /api/explain`)**: Optionally uses Google Gemini to rank the rule-generated action IDs by household relevance. The model **cannot** invent health claims or alter recommendation text—its output is strictly validated as an exact permutation of trusted action IDs, falling back to the standard deterministic plan on any error.
- **One-Way Trip Emissions Comparison (`tripImpact`)**: Compares baseline vs. alternative travel modes (`car`, `motorcycle`, `transit`, `walk`) using UK government 2024 greenhouse gas conversion factors (`kg CO2e`), clearly stating assumptions and scope.

---

## Architecture & Module Reference

Zero runtime or development dependencies—built with native Node.js (>= 20) ES modules and vanilla HTML/CSS/JS (no build step).

| File | Purpose & Key Functions |
| :--- | :--- |
| `lib/server.js` | `createApp`: routes `/api/*` through per-IP rate limiters, applies security headers, and delegates everything else to the static handler. |
| `lib/static.js` | Static file serving from `public/` with path-traversal and malformed-URI guards. |
| `lib/securityHeaders.js` | Security headers shared by the local server (mirrors `vercel.json`). |
| `lib/http.js` | `send`, `method` (405), `queryParams`, `isJsonRequest`, `fetchJson` (8s timeout) and `readJson` (8 KB limit, streamed or pre-parsed bodies). |
| `lib/validation.js` | `parseCityQuery`, `parseCoordinates`, `isValidAqi`: input validation shared by the API handlers. |
| `lib/rateLimit.js` | `createRateLimiter` sliding-window limiter returning `429` with `Retry-After`. |
| `lib/services/*.js` | Upstream clients that validate and normalize responses: `geocoding`, `airQuality`, and `gemini` (action ranking; accepts only an exact permutation of trusted IDs). |
| `api/*.js` | Thin handlers (`locations`, `air`, `explain`): method/validation checks, one service call, error mapping. Used by Vercel and the local server. |
| `lib/planner.js` | Domain logic: `validateProfile`, `category`, `upcomingHours`, `bestForecast`, `makePlan` (one builder per action), `formatHour`, `tripImpact`. |
| `public/lib/planner.js` | Browser copy of `lib/planner.js` (Vercel serves only `public/`). Refresh with `npm run sync`; a test fails if the copies differ. |
| `public/client.js` | Browser entry point: state, event wiring and request cancellation (`AbortController`). |
| `public/js/*.js` | Browser modules: `api` (fetch wrappers), `actionCards` (accessible cards, no `innerHTML`), `results` (air, forecast, impact rendering), `storage` (`localStorage`), `city`, `dom`. |
| `public/index.html` & `public/styles.css` | Semantic, responsive, WCAG AA-contrast UI with skip-link, keyboard focus styles, and `prefers-reduced-motion` support. |

--- | :--- |
| `lib/server.js` | HTTP server (`createApp`), static asset serving with path-traversal and malformed-URI guards, security headers, and per-IP sliding-window rate limiting on `/api/*`. |
| `lib/http.js` | Shared server helpers: `send` (JSON + `no-store`), `method` (405 enforcement), `fetchJson` (8s `AbortSignal.timeout`), and `readJson` (8 KB body size limit). |
| `lib/rateLimit.js` | `createRateLimiter` sliding-window rate limiter returning `429` with `Retry-After` when limits are exceeded. |
| `api/locations.js` | Validates city query (`2–80` Unicode letters/spaces/punctuation) and queries Open-Meteo geocoding. |
| `api/air.js` | Validates coordinates (`lat` in `[-90, 90]`, `lon` in `[-180, 180]`) and normalizes current + hourly US AQI & PM2.5 data. |
| `api/explain.js` | Opt-in Gemini prioritization endpoint; enforces `GEMINI_API_KEY` + `AI_RATE_LIMIT_CONFIRMED=1`, `application/json`, strict profile/AQI validation, and exact permutation checking. |
| `public/lib/planner.js` | Core domain logic shared between client and server: `validateProfile`, `category`, `bestForecast`, `makePlan`, `formatHour`, and `tripImpact`. |
| `public/app.js` | Client state, `localStorage` persistence, `AbortController` request cancellation, accessible DOM rendering (no `innerHTML`), and live announcements. |
| `public/index.html` & `public/styles.css` | Semantic, responsive, WCAG AA-contrast UI with skip-link, keyboard focus styles, and `prefers-reduced-motion` support. |

---

## Security & Privacy

- **Zero Exposed Secrets**: `GEMINI_API_KEY` and `GEMINI_MODEL` are read strictly on the server and never sent to the browser.
- **Strict Input & Output Validation**: All query parameters, coordinates, JSON bodies (8 KB cap, `Content-Type: application/json`), and AI responses (exact ID permutation) are validated before use.
- **Defense-in-Depth Headers**: `Content-Security-Policy` (`default-src 'self'`, `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Cross-Origin-Resource-Policy`.
- **XSS Prevention**: All dynamic DOM updates use `document.createElement` and `textContent`—never `innerHTML`.
- **Rate Limiting**: Built-in per-IP sliding-window rate limiting in `server.js` (`60 req/min` for data APIs, `15 req/min` for `/api/explain`), plus explicit `AI_RATE_LIMIT_CONFIRMED=1` gating for serverless deployments paired with a distributed firewall rule.
- **Minimal Data Sharing**: Preferences stay in browser `localStorage`. Only city search text/coordinates go to Open-Meteo; if Gemini prioritization is requested, only routine selections and current AQI are sent (never city or coordinates).

---

## Accessibility & Efficiency

- **WCAG AA Contrast & Readability**: All primary and muted text colors meet WCAG AA contrast ratios against their backgrounds, with clear `3px` `:focus-visible` outlines and a skip-to-content link.
- **Assistive Technology Support**: Semantic landmarks (`<header>`, `<main>`, `<footer>`, `<fieldset>`), `aria-live="polite"` status regions, and `aria-pressed` / `aria-label` attributes on interactive plan controls.
- **Responsive & Motion-Safe**: Adapts cleanly from desktop to mobile (`800px` and `500px` breakpoints) and honors `@media (prefers-reduced-motion: reduce)`.
- **Zero-Dependency Efficiency**: No `node_modules`, fast cold starts, `AbortController` cancellation for superseded searches/plans, and `Cache-Control: public, max-age=300` on location and air responses.

---

## Testing

The test suite uses Node's built-in test runner (`node --test`) with mocked upstream responses (no external network requests or API keys required) and runs automatically in CI via `.github/workflows/test.yml`.

- **`test/planner.test.js`**: Profile validation without coercion, US AQI category boundaries, 12-hour forecast window filtering, household/severe-smog plan tailoring, UTC timezone fallback, and trip emissions math (including prototype-pollution and out-of-range guards).
- **`test/api.test.js`**: Security headers, static asset serving, `HEAD` requests, `404`/`400`/`405` handling, location & coordinate validation, Open-Meteo parsing & outage handling, opt-in AI gating, oversized payload rejection, malformed AI JSON rejection, and `429` rate-limit enforcement.
- **`test/validation.test.js`, `test/services.test.js`, `test/http.test.js`**: Input parsing boundaries, upstream payload validation and outages, Gemini permutation/model-name checks (API key sent in a header, never the URL), and body-size limits.
- **`test/client.test.js`**: Browser modules (city validation, `localStorage` round-trip, stale-reading logic) and a guard that `public/lib/planner.js` matches `lib/planner.js`.
- **`test/rateLimit.test.js`**: Sliding-window allowance, per-key isolation, `Retry-After` calculation, and window expiry.

```sh
# Syntax-check every module + full test suite
npm run check

# Run unit & integration tests only
npm test

# Copy lib/planner.js to public/lib/planner.js after editing the planner
npm run sync
```

---

## Run Locally

Requires **Node.js 20 or newer**. No `npm install` is needed.

```sh
npm start
# Open http://localhost:3000
```

Gemini prioritization is optional and disabled by default. To enable it locally, set `GEMINI_API_KEY` and `AI_RATE_LIMIT_CONFIRMED=1` in your shell environment before running `npm start` (Node does not load `.env` files automatically).

---

## Deploy on Vercel

1. Import the repository into Vercel as an **Other** framework project (`vercel.json` sets `public` as the output directory and configures security headers).
2. Configure a distributed Vercel Firewall rate-limit rule on `POST /api/explain` and set spending limits in Google AI Studio / Cloud.
3. Add `GEMINI_API_KEY` and `AI_RATE_LIMIT_CONFIRMED=1` (and optionally `GEMINI_MODEL`, defaulting to `gemini-2.5-flash`) in Vercel environment variables, then redeploy.

---

## Limitations & Attribution

- Open-Meteo provides regional modelled forecasts, not street-level sensor readings.
- Trip emissions use [UK Government 2024 greenhouse gas conversion factors](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024) (`car`: `0.16691`, `motorcycle`: `0.11367`, `transit`: `0.12999`, `walk`: `0` kg CO2e/km) for illustrative one-way comparisons; they exclude upstream emissions and do not measure personal pollutant exposure.
