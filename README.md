# SaafDay

SaafDay is a lightweight, privacy-conscious web application that helps families and communities navigate severe winter smog and urban air pollution. It combines location-specific air-quality forecasts with a household's daily routine to suggest low-emission habits, practical indoor air-quality actions, and trip emissions comparisons—clearly explaining the reasoning and trade-offs behind each choice.

> [!NOTE]
> SaafDay is an everyday planning aid, not a medical device or personal exposure monitor. Follow official local air-quality and health advisories during severe pollution episodes.

---

## Key Features

- **City-Level Air Quality & 12-Hour Forecast (`GET /api/locations`, `GET /api/air`)**: Searches cities via Open-Meteo's geocoding API and retrieves modelled US AQI, PM2.5, and hourly forecasts in local time, warning users when model data is over 3 hours old.
- **Tailored Household & Smog Action Plan (`shared/actions.js`)**: Generates three actionable recommendations (`outside`, `home`, `travel`) plus swap-in alternates tailored to US AQI severity (including severe smog guidance above AQI 200 such as draft sealing, damp-mopping, clean-room purifier placement, and N95/FFP2 masks for unavoidable trips), household context (children, air purifier, schedule flexibility), and the lowest forecast window in the next 12 hours.
- **Interactive Plan Customization (`public/js/actionCards.js`)**: Users can add actions to their day, swap to an alternate idea, or skip items, with full keyboard and screen-reader support (ARIA toggle buttons with `aria-pressed`, focus kept on the pressed control, and live status announcements).
- **Safe Opt-In GenAI Prioritization (`POST /api/explain`)**: Optionally uses Google Gemini to rank the rule-generated action IDs by household relevance. The model **cannot** invent health claims or alter recommendation text—its output is strictly validated as an exact permutation of trusted action IDs, falling back to the standard deterministic plan on any error.
- **One-Way Trip Emissions Comparison (`tripImpact`)**: Compares baseline vs. alternative travel modes (`car`, `motorcycle`, `transit`, `walk`) using UK government 2024 greenhouse gas conversion factors (`kg CO2e`), clearly stating assumptions and scope.

---

## Architecture

No runtime dependencies: native Node.js (>= 22) ES modules on the server and vanilla HTML/CSS/JS in the browser. TypeScript is used only as a dev-time type checker over JSDoc-annotated JavaScript.

```
shared/   Domain logic used by BOTH browser and server (single source of truth)
lib/      Server only: HTTP helpers, route wrapper, config, cache, rate limiter, upstream clients
api/      Thin route definitions — deployed as Vercel functions and mounted by lib/server.js
public/   Static UI: index.html, styles.css, client.js (controller) and js/ (modules)
scripts/  build.js copies shared/ into public/shared/ for static hosting
test/     unit/ and integration/ suites (node:test), plus helpers/
```

**Request flow:** `api/*.js` → `createRoute` (method check + error boundary) → validation (`lib/validation.js`, `shared/`) → upstream client (`lib/services/*`, cached) → normalized JSON.
**Browser flow:** `client.js` wires events and state → pure modules decide (`plan.js`, `choices.js`, `shared/*`) → DOM modules render (`results.js`, `actionCards.js`) via cached, typed element refs (`elements.js`).

### Design principles

- **One source of truth.** Domain rules live once in `shared/`; security headers live once in `vercel.json` (the local server reads them); user-facing client copy lives in `public/js/messages.js`.
- **Pure logic, thin I/O.** Decisions (AQI bands, plan rules, card state transitions, forecast selection, emissions) are pure functions with unit tests; DOM and network code stays small.
- **One error boundary.** Services throw `UpstreamError` (→ 502) or `HttpError` (→ its status); anything else is a logged 500. Internal details are never returned to the browser.
- **Typed without a build.** `tsconfig.json` enables `strict` `checkJs`; types are defined in `shared/types.js` and enforced in CI.

### Module reference

| Module | Responsibility |
| :--- | :--- |
| `shared/types.js` | JSDoc types: `Profile`, `AirReading`, `Action`, `City`, `AqiCategory`, … |
| `shared/profile.js` | `validateProfile` (no coercion, unknown keys dropped), `MODES`, `TIMES`. |
| `shared/aqi.js` | Data-driven US EPA AQI bands: `category`, `isValidAqi`. |
| `shared/forecast.js` | `upcomingHours` (12-hour window), `bestForecast`, `formatHour` (time-zone aware, UTC fallback). |
| `shared/actions.js` | `makePlan`: one builder per action (outside / home / travel) with immutable alternates. |
| `shared/emissions.js` | `EMISSION_FACTORS` (UK 2024) and `tripImpact`. |
| `lib/config.js` | Constants, upstream URLs, rate limits, and `readAiConfig` (all environment access). |
| `lib/route.js` | `createRoute`: method enforcement and the single error boundary for API handlers. |
| `lib/errors.js` | `HttpError` (safe client message + status) and `UpstreamError`. |
| `lib/http.js` | `sendJson`, `fetchJson` (8 s timeout, failures → `UpstreamError`), `readJson` (8 KB → 413, malformed → 400). |
| `lib/cache.js` | Bounded TTL cache with in-flight request coalescing. |
| `lib/rateLimit.js` | Sliding-window limiter with bounded memory (expired-key pruning + LRU eviction). |
| `lib/services/*.js` | Open-Meteo geocoding and air-quality clients (validated, normalized, cached) and Gemini ranking (permutation-checked). |
| `lib/static.js` | Static files with an extension allowlist, traversal and malformed-URI guards; mounts `shared/` at `/shared/`. |
| `lib/server.js` | `createApp`: security headers, per-IP rate limits, routing, slow-client timeouts. |
| `public/client.js` | Controller: state, event wiring, "latest request wins" cancellation. |
| `public/js/` | `api` (fetch wrappers), `plan` and `choices` (pure UI logic), `results` and `actionCards` (rendering), `elements` (typed DOM refs), `storage`, `city`, `latestRequest`, `messages`. |

---

## Security & Privacy

- **Secrets stay server-side.** `GEMINI_API_KEY` is read only in `lib/config.js` and sent to Google in a header, never in a URL or to the browser.
- **Validate everything.** Query strings, coordinates, JSON bodies (8 KB limit, `application/json` only), upstream payloads, and AI output (must be an exact permutation of trusted action IDs) are validated before use. The model can only reorder rule-based actions, never add text.
- **Headers (from `vercel.json`, also applied locally):** strict CSP (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, **Trusted Types** required), HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP and CORP.
- **XSS-safe rendering.** The UI only uses `textContent`/`createElement`; a test fails if `innerHTML`-style sinks appear.
- **Abuse controls.** Per-IP rate limits (60/min data, 15/min AI) with bounded memory, `Sec-Fetch-Site` rejection of cross-site AI calls, slow-client timeouts, and AI disabled until `AI_RATE_LIMIT_CONFIRMED=1` confirms a distributed limit in production.
- **Minimal data sharing.** Preferences stay in `localStorage`. Only the city search/coordinates go to Open-Meteo; Gemini receives routine choices and AQI only (no location).

---

## Accessibility

Audited with axe-core 4.14 (WCAG 2.0/2.1/2.2 A & AA + best practices) on the initial page, city results, and a completed plan, on desktop and mobile widths: **0 violations**.

- Semantic landmarks and labelled regions, lists for results/forecast/actions, and a `<dl>` for readings.
- Card buttons follow the ARIA toggle pattern: constant visible labels that match the accessible name (WCAG 2.5.3), state in `aria-pressed`, groups labelled by the card title, and focus retained after each change.
- Live regions announce search, plan and choice updates without duplicate announcements.
- Field errors use `aria-invalid` and `aria-describedby`; new-tab links say so; decorative glyphs are `aria-hidden`.
- WCAG AA contrast, visible `:focus-visible` outlines, skip link, and `prefers-reduced-motion` honored in both CSS and JS scrolling.

## Efficiency

- Server-side TTL cache with request coalescing: repeated or concurrent lookups for the same city/coordinates reach Open-Meteo once per 5 minutes.
- `Cache-Control: public, max-age=300` on public data; `no-store` on everything else.
- `<link rel="modulepreload">` for the whole module graph (a test keeps the list in sync) avoids an import waterfall.
- Card interactions re-render only the affected card; superseded searches and plan requests are aborted.
- No frameworks, no runtime dependencies, no bundle.

---

## Testing & Quality Checks

```sh
npm run typecheck      # strict type check of all JS via JSDoc (tsc --checkJs)
npm test               # unit + integration tests (node:test)
npm run test:coverage  # same, failing below 95% lines / 90% branches / 95% functions
npm run check          # typecheck + coverage (what CI runs)
```

Upstream services are mocked, so tests need no network or API keys. Current coverage: ~99% lines, ~97% branches.

- **Unit (`test/unit/`)**: domain rules and AQI boundaries, validation, route error mapping, HTTP helpers, cache TTL/coalescing/eviction, rate-limit sliding window and memory bounds, upstream clients and Gemini permutation checks, and the browser's pure modules (card state machine, forecast selection, impact text, storage, request cancellation, API client).
- **Integration (`test/integration/`)**: the real HTTP server — security headers on every response, validation-before-upstream, outage handling without leaking details, AI gating (503/415/403/400/413/502), 429 rate limiting, static file safety (traversal, unknown types, prototype keys), the HTML↔JS contract (every element ID and preloaded module), and the build output.

---

## Run Locally

Requires **Node.js 22 or newer**.

```sh
npm install   # dev tooling only (TypeScript); the app itself has no dependencies
npm start     # http://localhost:3000
```

Gemini prioritization is optional and disabled by default. To enable it, set `GEMINI_API_KEY` and `AI_RATE_LIMIT_CONFIRMED=1` in the environment before `npm start` (`.env` files are not loaded automatically).

---

## Deploy on Vercel

1. Import the repository as an **Other** framework project. `vercel.json` runs `npm run build` (copies `shared/` into `public/shared/`), serves `public/`, and sets the security headers.
2. Configure a Vercel Firewall rate-limit rule for `POST /api/explain` and a spending limit for the Gemini key.
3. Add `GEMINI_API_KEY` and `AI_RATE_LIMIT_CONFIRMED=1` (optionally `GEMINI_MODEL`, default `gemini-2.5-flash`), then redeploy.

---

## Limitations & Attribution

- Open-Meteo provides regional modelled forecasts, not street-level sensor readings.
- Trip emissions use [UK Government 2024 greenhouse gas conversion factors](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024) (`car`: `0.16691`, `motorcycle`: `0.11367`, `transit`: `0.12999`, `walk`: `0` kg CO2e/km) for illustrative one-way comparisons; they exclude upstream emissions and do not measure personal pollutant exposure.
