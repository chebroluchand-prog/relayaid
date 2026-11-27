# RelayAid

Real-time disaster relief coordination for India. Citizens file emergency requests, Gemini triages and checks them for nearby duplicates, an explainable matcher assigns volunteers and NGOs, and an operations command center follows live NDMA Sachet alerts.

**Repository description:** Real-time disaster relief coordination for citizens, volunteers, NGOs, and operations staff, with India's NDMA Sachet alert feed.

## What it does

Citizen intake leads to Gemini triage and deduplication, then an explainable matching engine, responder dispatch and handover, and a live command center.

| Route | Who uses it | What it does |
| --- | --- | --- |
| `/` | Citizen | Structured emergency intake with silent anonymous sign-in |
| `/track` | Citizen | Live status of that person's own requests |
| `/responder` | Volunteer or NGO | Onboarding, open pool, accept/decline, status, handover |
| `/command` | Operations | Map, queue, Sachet alerts, optimizer, briefing, activity console |

Header roles are `citizen`, `responder`, and `ops`. Google sign-in is optional. Intake does not wait for it.

## Citizen intake (`/`)

`RequestIntake` signs the visitor in anonymously with Firebase Auth so a request can be filed immediately. If anonymous auth is disabled, the form keeps the request in `localStorage` under `relayaid_offline_queue` and retries when the browser is online. A service worker (`public/sw.js`) caches the app shell and OpenStreetMap tiles.

The form collects:

- Category: food, medicine, rescue, shelter, or other (with category-specific subfields)
- Name, phone (10-digit validation), and an optional landmark
- GPS via the browser, or a Leaflet pin with lockable manual latitude/longitude (map center defaults to Hyderabad)
- People affected, including children, elderly, and disabled (`total` stays at least the sum of vulnerable counts)
- Situation: safe but needs assistance, stranded, trapped, or immediate danger
- Hazards: rising water, electrical wires, structural damage, fire, blocked road, unknown
- Access: road, walking only, boat required, or unknown
- How long ago the situation started, plus required responder headcount (`personnelRequired`)
- Optional details, with urgency low / medium / high / critical and an AI priority toggle/override

Voice input uses the browser speech API in Hindi (`hi-IN`, the default), English (India), Telugu, Tamil, or Bengali, alongside quick sample dictation presets. `POST /api/polish-voice` cleans the transcript and, for a regional language, adds an English translation. The raw transcript is kept if that call fails.

A scene photo or form analysis triggers `POST /api/advanced-triage`, which returns urgency reasoning, a scene assessment, and a recommended team, supplies, and response window. A standalone `POST /api/multimodal-intake` endpoint is also available for photo mission decomposition (detected situation, danger level, suggested headcount, and 2–4 mission sub-tasks). The citizen can accept the suggested urgency or override it.

On description blur, `POST /api/duplicate-check` loads active requests and asks Gemini whether this report matches one within about 400 meters (`0.005` degrees), returning `isDuplicate`, `duplicateOfId`, `similarityScore`, and `reasoning`. Before writing to Firestore, `RequestIntake` also checks pending requests in the same category within 150 meters (`0.15` km) to prevent duplicate submissions. A separate `POST /api/triage` endpoint scores free text for category, urgency, entities, and vulnerability flags, and falls back to the human-selected values if Gemini times out (5 seconds) or errors. After submission, the view switches to `RequestTracking` for real-time status updates and hazard-adjusted Haversine ETA estimation.

## Matching

`server/matchingEngine.ts` runs every 30 seconds and on `POST /api/run-matching`. It only considers `pending` requests.

A responder is eligible when their skills cover the category (`food` and `food_aid` count as the same), they are not in `declinedBy`, and they have capacity. An individual must have `available: true` and is limited to one active assignment. An organization must have `availableManpower` at least equal to `personnelRequired`.

Score:

```
urgency weight (critical 100, high 70, medium 40, low 10)
− (distance km × 5)
+ (trust score × 0.1)
+ 50 when disaster mode is on
```

Distance is a local Euclidean approximation (`√(Δlat² + Δlng²) × 111`). The winning assignment is written to `matches` and onto the request as `matchReasoning` (`matched_responder_name`, `distance_km`, `trust_score`, `urgency_weight`, `priority_score`, `match_reason_summary`). Individuals are marked unavailable in the same batch. Organization manpower in Firestore changes on accept, not at match time. The engine still decrements its in-memory count so one cycle cannot over-assign an NGO.

## Responder portal (`/responder`)

First visit asks the signed-in user to onboard as an individual or an organization (name, phone, skills, and for an NGO: organization name, contact person, and `totalManpower`). Switching the header role to Responder creates a starter profile near Hyderabad if one does not exist. Supports tabs for Pending Dispatches, Open Emergencies Pool, Active Duty List (also reachable via `/responder?tab=active`), and Completed Dispatches.

From the open pool or the command map, a responder claims a pending request through a Firestore transaction in `src/lib/claimService.ts`. Organizations choose how many people to send. Declining adds the responder id to `declinedBy`, restores availability, returns the request to `pending`, and triggers `/api/run-matching`. A **Sync Capacity** transaction recalculates `availableManpower` (or individual availability) from active tasks.

Status moves `accepted` → `en_route` → `delivered` (with `in_progress` also supported in queue and tracking views). Delivery requires a confirmation note (or quick preset) and supports an optional photo (up to 8 MB, compressed on canvas to max 800 px JPEG) with an expandable preview modal. Organizations edit stock in `ResponderInventoryModal`: food rations, water, medical kits, shelter kits, boats/vehicles, and custom items. The types also allow ambulances and trucks.

## Citizen tracking (`/track`)

`TrackRequests` lists all requests belonging to the signed-in user (`requesterId == uid`), ordered newest first. Selecting a request opens `RequestTracking`, which subscribes to real-time status updates, shows the 4-step progress timeline, and estimates arrival time from Haversine distance adjusted for flood or blocked-road hazards.

## Command center (`/command`)

- **Impact strip.** Active, critical, and resolved counts, responder count, utilization, and a CSV export of matches.
- **Situation briefing.** `GET /api/ai-situation-brief` plus a read-aloud control (`speechSynthesis`). The server returns a plain-text `briefing` string. The banner also looks for `threatLevel`, `executiveSummary`, `immediateActions`, and `criticalBottlenecks`, so those fields stay empty unless the payload is an object.
- **Map** (`CommandCenterMap`). Grouped request and responder pins (`~100m` coordinate clustering with overlapping record drill-down), hazard polygons, weather markers, and predictive hotspot overlays from `GET /api/predictive-heatmap`. Tabs: current, all India, state-wise (14 centroids in `INDIAN_STATES`), and forecast (opens an alert severity breakdown modal). Scope is local (Telangana service area) or national. `[LIVE]` and `[FALLBACK]` reflect `isSachetLive`. Clicking a hazard polygon or alert card opens `AlertDetailsModal` with real-time sector impact metrics, needs breakdown, and public safety advisories. Responders and ops can claim from a pin. Ops users can trigger `POST /api/simulate-alert` to publish a Hyderabad flood alert and turn disaster mode on.
- **Live queue.** Active requests grouped as critical, high, and monitoring, with phone numbers hidden from citizens. Ops and responders can claim. Delivered requests are listed separately.
- **Activity console.** Firestore-driven triage and match lines, plus a 12-second operational ticker. It starts collapsed.
- **Resource optimizer** (`ResourceOptimizerModal`). `GET /api/resource-optimizer` bins open requests and responder inventory into three Hyderabad zones (Musi / east, Old City, Cyberabad) and asks Gemini for transfer actions. Dispatch writes those actions into `requests`.

`src/components/Map.tsx` is a smaller Leaflet polygon view. The router mounts `CommandCenterMap` instead.

Disaster mode in the header comes from `GET /api/admin/list-alerts` every 30 seconds. Any unexpired, non-archived alert with `inServiceArea` turns the badge on and shows the newest headline.

## NDMA Sachet

`server/alertFetcher.ts` polls `https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails` (3 tries, 15s timeout). On a TLS chain error it retries once with certificate verification disabled for that host only.

Each alert is normalized to CAP-like fields. A centroid becomes a 0.2° box. Severity colors map to Extreme / Severe / Moderate / Minor. An alert is in the service area when its area or warning text contains Telangana, Hyderabad, Ranga Reddy, or Secunderabad.

Live data is kept in memory. A failed fetch keeps unexpired cached alerts. If the cache is empty, four baseline alerts are served (an expired Hyderabad flood, plus Odisha cyclone, Kerala landslide, and Rajasthan heatwave samples). Logs use `[LIVE]` and `[FALLBACK]`.

Polling is every 10 minutes while the feed is live and every 60 seconds while it is not. `GET /api/disaster-status` reports mode, hazard polygon, the +50 match bonus, and the time until the next poll. In-service alerts also flip disaster mode. An archival check runs every 2 minutes.

## API

| Method | Path | Role |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness |
| `GET` | `/api/disaster-status` | Disaster mode, polygon, Sachet poll state |
| `GET` | `/api/admin/list-alerts` | Active alerts from the in-memory Sachet cache |
| `POST` | `/api/triage` | Text triage. Body: `details`, `category`, `urgency` |
| `POST` | `/api/advanced-triage` | Full triage, optional `imageBase64` |
| `POST` | `/api/multimodal-intake` | Photo mission decomposition. Requires `imageBase64` |
| `POST` | `/api/polish-voice` | Body: `transcript`, `language` |
| `POST` | `/api/duplicate-check` | Body: `description`, `lat`, `lng` |
| `GET` | `/api/resource-optimizer` | Query: `alertEvent`, `areaDesc`, `severity`, `urgency` |
| `GET` | `/api/predictive-heatmap` | Three Hyderabad hotspots; counts prefer live requests, otherwise fixed baselines |
| `GET` | `/api/ai-situation-brief` | Two-sentence briefing from live counts |
| `POST` | `/api/simulate-alert` | Writes a simulated in-service flood alert |
| `POST` | `/api/run-matching` | One matching cycle |
| `POST` | `/api/seed` | Returns `{ "message": "Seeded" }` and writes nothing |

Gemini models in the server are `gemini-3.6-flash` (triage, multimodal, optimizer, duplicates, briefing) and `gemini-3.5-flash` (voice polish and advanced triage). There is no authentication on these routes.

## Data

Firestore collections, also described in `firebase-blueprint.json`:

- `users/{uid}` — `name`, `email`, `role`
- `requests/{id}` — intake, triage, match, duplicate, and delivery fields from `src/types.ts`
- `responders/{uid}` — type, skills, location, trust score, manpower, inventory
- `matches/{id}` — assignment written by the engine
- `official_alerts/{id}` — normalized Sachet or simulated alerts

The client uses a named Firestore database from `firestoreDatabaseId`, with multi-tab persistent cache. The server tries `firebase-admin` against that project and database, then falls back to the client SDK without a user. `firestore.rules` is the intended ruleset. It still allows `request.auth == null` on several writes so that fallback can succeed. `security_spec.md` describes a stricter model than the rules currently enforce. Anyone signed in can change their own `users` role from the header.

## Stack

React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router 7, Leaflet / react-leaflet, Lucide, Motion. The Express server in `server.ts` is started with `tsx` and, outside production, mounts Vite in middleware mode. Production serves `dist/`. Other server libraries: `axios`, `fast-xml-parser`, `dotenv`, `@google/genai`, `firebase-admin`.

`npm run dev` is the app. The Express process is the only server; Vite is not started separately.

## Local setup

1. Node.js 20 or newer.
2. `npm install`
3. Copy `.env.example` to `.env` and set `GEMINI_API_KEY`.
4. Copy `firebase-applet-config.example.json` to `firebase-applet-config.json` and fill in the Firebase web app values. Enable Anonymous and Google sign-in. Deploy `firestore.rules` to the database id in that file.
5. `npm run dev` — http://localhost:3000
6. Production: `npm run build`, then `npm start` (serves `dist/` because the `start` script is detected). `npm run lint` is `tsc --noEmit`.

`read-alerts.js` and `wipe.js` use Application Default Credentials and read `projectId` and `firestoreDatabaseId` from `firebase-applet-config.json` (with optional `FIREBASE_PROJECT_ID` and `FIRESTORE_DATABASE_ID` environment overrides). `wipe.js` deletes every `official_alerts` document. `test-genai.js` and `test-read.js` are local probes.

## Environment and files kept out of Git

| Name | Required | Used for |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes, for AI routes | `@google/genai` |
| `firebase-applet-config.json` | Yes | Client and server Firebase config, including the web API key |
| `PORT` | No | Listen port, default `3000` |
| `NODE_ENV` | No | `production` serves `dist/` instead of the Vite dev middleware |
| `DISABLE_HMR` | No | `true` turns off Vite HMR and file watching |
| `APP_URL` | No | Optional public origin (not read by the current code) |
| `GOOGLE_APPLICATION_CREDENTIALS` | Only for `read-alerts.js` / `wipe.js` (or server Admin SDK auth) | Firebase Admin application default credentials |
| `FIREBASE_PROJECT_ID` / `FIRESTORE_DATABASE_ID` | No | Optional overrides for `read-alerts.js` and `wipe.js` |

Do not commit `.env`, `firebase-applet-config.json`, or a Firebase service-account JSON. Those are listed in `.gitignore`. The example files are safe to commit.

## Remote

This folder is a local Git repository with no remote.

```bash
git remote add origin <repository-url>
git push -u origin master
```

Use `main` instead of `master` if you rename the branch first (`git branch -M main`).

Suggested GitHub description:

> Real-time disaster relief coordination for citizens, volunteers, NGOs, and operations staff, with India's NDMA Sachet alert feed.
