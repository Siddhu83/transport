# 07. Master Engineering Roadmap & Sprint Execution Plan

## 1. Executive Summary & Delivery Strategy

This document details the master engineering roadmap for developing, testing, and deploying the College Transport Management System. The roadmap is structured around the **Decoupled Dual-Plane Architecture** defined in [02. System Architecture & Topology](https://github.com/Siddhu83/transport/docs/02_system_architecture.md), ensuring strict isolation between the **High-Frequency Ingestion Hot Path** (Fastify + Redis 7 + SSE) and the **Transactional Persistence Cold Path** (Prisma + Supabase PostgreSQL).

### Delivery Velocity & Milestones:
- **Phase 1 (Sprints 1–3) — ✅ Completed:** Foundation, Infrastructure & Telemetry Ingestion Engine
- **Phase 2 (Sprints 4–6) — ✅ Completed:** SSE Real-Time Streaming & WebGL Map Rendering
- **Phase 3 (Sprints 7–9) — ✅ Completed (UI & Web/PWA):** Driver Kiosk UI Redesign (Poppins, Responsive SOS, Spaced Dot QR), Offline Ring Buffer & Capacitor Config
- **Phase 4 (Sprints 10–12) — ✅ Completed:** SOS Breakdown Proximity Matching & BullMQ Alert Dispatch Engine
- **Phase 5 (Sprints 13–15) — ✅ Completed:** Student PWA & APSRTC-Inspired Dynamic Route Manifest Engine
- **Phase 6 (Sprints 16–17) — ✅ Completed:** Shift Continuity & Ephemeral QR Delegation Engine
- **Phase 7 (Sprint 18) — ✅ Completed:** Spatial Safety & Off-Route Detour Detection Engine
- **Phase 8 (Sprints 19–21) — ✅ Completed:** Dynamic Route & Stop Ingestion Engine (Visual Studio & KML/GPX)
- **Phase 9 (Sprint 22+) — ✅ Completed:** Frontend UX Polish, 404 Resilience, Skeletons, Directional Arrow Markers & Dual-Theme Fleet Palette (`busMarker.ts`), Unified Poppins `unslop` UI Pass (`RideStatusSheet`, `AdminLogin`, `ControlTower`, `RouteStudio`) & SOS Alert/Cache Reliability Fixes
- **Phase 10 (Sprints 23–24) — ✅ Completed:** Fleet Lifecycle, Bus CRUD & Crew Credential Provisioning (`BACKEND/src/modules/buses`, `FleetManager.tsx`, `BusOnboardingModal.tsx`, dynamic `RouteStudio` bus selector, and `DRIVER_APP` auth hydration)
- **Phase 11 (Sprints 25–26) — ✅ Code & CI Complete (`hardware endurance check optional`):** Native Android Capacitor APK Wrapper, Cloud CI Signed Release Pipeline, Runtime URL Switcher, Doze-Proof Foreground Service (`TrackingService.java`), Startup GPS Readiness Check, Native QR Image Sharing & Server Clock Auto-Calibration
- **Phase 12 (Sprints 27–28) — ✅ Version 1 Complete:** Infrastructure Hardening (`circuitBreaker.ts`, `rateLimiter.ts`, Prisma `5s` timeout, global error handler, graceful shutdown, `/healthz` + `/readyz`), Free-Tier Cloud Deployment (`Render` + `Cloudflare Workers` + `Aiven`), CI Pipeline & Fleet Concurrency Load Harness (`loadTest.ts`)

---

## 2. Phase Breakdown & Timeline Overview

| Phase | Sprints | Status | Focus Area | Core Milestone Deliverable |
| :--- | :---: | :---: | :--- | :--- |
| **Phase 1: Ingestion Foundation** | Sprints 1–3 | ✅ Done | Core Infra, Auth & Redis Ingestion | Sub-2ms Redis Ingestion (`POST /api/v1/telemetry/ping`) |
| **Phase 2: Real-Time Canvas** | Sprints 4–6 | ✅ Done | SSE Broadcaster & WebGL Map Engine | 60 FPS LERP Map Rendering + `/snapshot` Fallback via SSE Fanout |
| **Phase 3: Driver Kiosk & Offline** | Sprints 7–9 | ✅ Done | Modular Console UI, Offline Buffer & Self-Hosted Fonts | Redesigned Driver App, Spaced QR Pass, Ring Buffer & Capacitor Manifest |
| **Phase 4: Emergency SOS Engine** | Sprints 10–12 | ✅ Done | Proximity Match, BullMQ & Admin HUD | Emergency Dispatch & Relief Vehicle Reroute Control Tower |
| **Phase 5: Student PWA & Linear Tracking** | Sprints 13–15 | ✅ Done | Student PWA & APSRTC Stop Manifest Engine | Dynamic Geofence Snapping & Linear Timeline UI Sync |
| **Phase 6: Shift Continuity & QR Delegation** | Sprints 16–17 | ✅ Done | Delegated QR Session & Relief Driver Portal | Zero-PII 4-Hour Shift Delegation & Real-Time Telemetry Audit |
| **Phase 7: Spatial Safety & Detour Engine** | Sprint 18 | ✅ Done | Spatial Detour Tracking & Warning Engine | Zero-DB Orthogonal Divergence Detection ($>300\text{m}$) & Live Detour Broadcasts |
| **Phase 8: Route & Stop Ingestion Engine** | Sprints 19–21 | ✅ Done | KML/GPX Parsers, Web Studio & Mobile Kiosk | 1-Tap Google My Maps Ingestion & Scoped Fleet Route Studio |
| **Phase 9: UX Polish, Arrows & UI Craft** | Sprint 22+ | ✅ Done | 404 Page, Skeletons, Directional Arrows, `unslop` UI & SOS Hardening | Zero-Layout Shift UX, Rotated Colored Bus Arrows, Refined Sheets/HUD & Clean SOS State |
| **Phase 10: Fleet Lifecycle & Bus CRUD** | Sprints 23–24 | ✅ Done | Schema Dual Crew, `/api/v1/buses` & Admin Fleet Manager UI | Transactional Bus + Driver + In-Charge Onboarding & Full Bus CRUD |
| **Phase 11: Native Android Doze-Proof APK** | Sprints 25–26 | ✅ Done (Code & CI) | Phases 11A–11C, Field GPS/Clock & Native QR Share Implemented | `TrackingService.java`, `GpsReadinessBanner`, Clock Sync & Signed CI APK |
| **Phase 12: Hardening & Production** | Sprints 27–28 | ✅ Done (V1 Release) | Hardening, Circuit Breakers, Timeouts, Cloud Stack & Load Harness | Circuit Breakers, 5s Prisma Timeout, Rate Limiting, Cloud Deploy & `loadTest.ts` |

---

## 3. Sprint-by-Sprint Execution Plan

### 3.1 Phase 1: Foundation, Infrastructure & Core Ingestion

#### Sprint 1: Project Scaffolding, Modular Architecture & Dockerized Environment
- **Objective:** Establish the development environment, Node.js 22 Fastify gateway, Redis 7 instance, Prisma v6 schema, and Docker Compose orchestration.
- **Key Tasks:**
  1. Initialize Node.js 22 LTS workspace with TypeScript 5.x and Fastify v5 application structure (`src/modules/{auth, telemetry, sos, routes}`).
  2. Configure Docker Compose for local development: Redis 7 container with geohash commands enabled, PostgreSQL 16 container with PostGIS extension.
  3. Initialize Prisma v6 ORM with Supabase transaction pooler connection settings (`DATABASE_URL_POOLED` on port `6543`, `connection_limit=10`).
  4. Setup GitHub Actions CI pipeline for linting, build checks, and TypeScript type validation.
- **Deliverables & Definition of Done (DoD):**
  - Executable `docker-compose up` bringing up Fastify, Redis 7, and PostgreSQL 16.
  - Passing automated type checks and linting rules.
- **Contract Mappings:** [02_system_architecture.md §5](https://github.com/Siddhu83/transport/docs/02_system_architecture.md#5-network--deployment-topology), [AGENT.md §2](https://github.com/Siddhu83/transport/AGENT.md#2-core-tech-stack-approved-versions-only).

#### Sprint 2: Core Data Models, PostgreSQL PostGIS Schemas & RBAC System
- **Objective:** Model user accounts, roles, routes, stops, and vehicles in PostgreSQL while delivering JWT authentication middleware.
- **Key Tasks:**
  1. Create Prisma schemas for `User`, `Role` (`SUPER_ADMIN`, `BUS_INCHARGE`, `DRIVER`, `STUDENT`), `Bus`, `Route`, `Stop`, and `RouteStop`.
  2. Implement PostGIS spatial columns (`GEOMETRY(LineString, 4326)` for route polylines and `GEOMETRY(Point, 4326)` for physical stops).
  3. Implement Fastify JWT authentication plugin (`@fastify/jwt`) with `HS256`/`RS256` token validation and RBAC guards.
  4. Build database seeding scripts containing mock data for 100 buses, 50 routes, 200 stops, and 2,000 student accounts.
- **Deliverables & Definition of Done (DoD):**
  - Database migrations applied cleanly with PostGIS types enabled.
  - Unit tests verifying JWT verification and role authorization matrix (`SUPER_ADMIN` down to `STUDENT`).
- **Contract Mappings:** [01_requirements_and_roles.md §2](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#2-role-based-access-control-rbac-matrix), [01_requirements_and_roles.md §3](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#3-actor-personas--functional-specifications).

#### Sprint 3: High-Frequency Telemetry Ingestion Hot Path (Fastify + Redis)
- **Objective:** Build the zero-database-write telemetry ingestion endpoint handling 60–100 coordinate updates every 2–4 seconds.
- **Key Tasks:**
  1. Implement `POST /api/v1/telemetry/ping` controller with Zod payload validation (`TelemetryPingSchema`).
  2. Build atomic Redis pipeline using `ioredis`: `GEOADD buses:live <lng> <lat> <busId>`, `HSET bus:<busId>:state`, and `EXPIRE bus:<busId>:state 30`.
  3. Implement ingestion guard checks: drop coordinates with accuracy \(> 35\text{m}\), suppress speed spikes \(> 140\text{ km/h}\), and reject timestamps with clock drift \(> \pm 60\text{s}\).
  4. Ensure absolute zero SQL calls or Prisma invocation within the ingestion handler path.
- **Deliverables & Definition of Done (DoD):**
  - Endpoint executing telemetry pings in under \(2\text{ ms}\) memory latency.
  - Integration tests verifying Redis key structure, geohash score, and TTL auto-expiration.
- **Contract Mappings:** [03_telemetry_and_realtime_protocol.md §2](https://github.com/Siddhu83/transport/docs/03_telemetry_and_realtime_protocol.md#2-ingestion-interface-contract-driver--backend), [AGENT.md §1.1](https://github.com/Siddhu83/transport/AGENT.md#1-system-invariants--strict-rules-do-not-violate).

---

### 3.2 Phase 2: Real-Time SSE Distribution & Map Engine

#### Sprint 4: Server-Sent Events (SSE) Distribution Engine & Redis Pub/Sub
- **Objective:** Build the high-efficiency real-time telemetry broadcaster streaming compact GeoJSON snapshots to connected clients.
- **Key Tasks:**
  1. Implement `GET /api/v1/telemetry/stream` SSE endpoint with proper headers (`text/event-stream`, `no-cache`, `keep-alive`).
  2. Implement Redis Pub/Sub listener on channel `telemetry:broadcast`.
  3. Build a **500ms micro-batch debounce throttle manager** in Fastify to aggregate coordinates into compact GeoJSON `FeatureCollection` snapshots.
  4. Implement route filtering parameter (`?routeId=<UUID>`) for student clients alongside global canvas view for Admin control tower.
- **Deliverables & Definition of Done (DoD):**
  - SSE manager fanning out snapshot frames at 500ms intervals to 2,000 concurrent listeners.
  - Heartbeat event emitter preventing network connection dropouts.
- **Contract Mappings:** [03_telemetry_and_realtime_protocol.md §4](https://github.com/Siddhu83/transport/docs/03_telemetry_and_realtime_protocol.md#4-client-distribution-stream-sse-protocol), [02_system_architecture.md §2](https://github.com/Siddhu83/transport/docs/02_system_architecture.md#2-telemetry-processing-pipeline-the-hot-path).

#### Sprint 5: WebGL Map Canvas Core & MapLibre GL JS Integration
- **Objective:** Setup the React 19 frontend application with Tailwind CSS v4 design tokens and hardware-accelerated MapLibre GL JS map layers.
- **Key Tasks:**
  1. Scaffold React 19 + Vite frontend application with Tailwind CSS v4 custom theme tokens (`--color-canvas-*`, `--color-status-*`).
  2. Create `FleetCanvas.tsx` wrapping MapLibre GL JS v4+ with custom obsidian dark-matter vector tile basemap.
  3. Implement WebGL `symbol` layer backed by a single GeoJSON source (`map.addSource('buses-source')`).
  4. Enforce strict rule: ZERO custom HTML DOM markers (`new maplibregl.Marker()`) anywhere in vehicle tracking components.
- **Deliverables & Definition of Done (DoD):**
  - Functional full-screen vector map maintaining 60 FPS while rendering 100 dynamic bus icons.
  - Design token architecture aligned with Airport FIDS high-contrast aesthetic.
- **Contract Mappings:** [05_frontend_guidelines.md §2](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#2-design-system--design-tokens-tailwind-css-v4--shadcnui), [05_frontend_guidelines.md §3](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#3-high-performance-map-implementation-maplibre-gl-js), [AGENT.md §1.2](https://github.com/Siddhu83/transport/AGENT.md#1-system-invariants--strict-rules-do-not-violate).

#### Sprint 6: Mathematical LERP Interpolation Engine & Vector State Buffer
- **Objective:** Implement client-side Linear Interpolation (LERP) movement smoothing and SSE stream integration hooks.
- **Key Tasks:**
  1. Build `useFleetInterpolation` hook utilizing continuous `requestAnimationFrame` animation loops.
  2. Implement mathematical LERP for `[lng, lat]` coordinates and heading angle wrap-around (\(0^\circ\) – \(360^\circ\)).
  3. Create `useTelemetryStream` hook for managing SSE connections, handling reconnection retries, and updating the LERP buffer.
  4. Add network status indicator pill (`[● LIVE 32ms]` / `[○ Reconnecting...]`) with tabular figure CSS (`tabular-nums`).
- **Deliverables & Definition of Done (DoD):**
  - Fluid, stutter-free vehicle movement between 3-second network telemetry intervals.
  - Zero layout shifts during numerical state changes.
- **Contract Mappings:** [05_frontend_guidelines.md §4](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#4-mathematical-client-side-smoothing-lerp-engine), [05_frontend_guidelines.md §6](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#6-real-time-telemetry-hook-integration).

---

### 3.3 Phase 3: Native Driver Kiosk & Cellular Dead-Zone Resilience

#### Sprint 7: Capacitor Native Android Container & Foreground Tracking Daemon
- **Objective:** Build the native Capacitor Android mobile wrapper with persistent foreground service for uninterrupted driver background tracking.
- **Key Tasks:**
  1. Initialize Capacitor v6 wrapper around the driver web application.
  2. Configure `AndroidManifest.xml` with permissions (`ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`, `WAKE_LOCK`).
  3. Implement native Android Foreground Service emitting persistent ongoing notification channel (`transit_driver_tracking_channel`, `IMPORTANCE_LOW`).
  4. Implement `requestBatteryExemption()` helper launching system intents to bypass Android Doze Mode restrictions.
- **Deliverables & Definition of Done (DoD):**
  - Standalone Android APK successfully running continuous location tracking when screen is locked or app is minimized.
  - Battery exemption prompt appearing cleanly on first driver login.
- **Contract Mappings:** [06_resilience_and_failure_modes.md §2](https://github.com/Siddhu83/transport/docs/06_resilience_and_failure_modes.md#2-mobile-os-survival-matrix-driver-android-background-telemetry).

#### Sprint 8: Cellular Dead-Zone Buffering & Batch Drain Flush Protocol
- **Objective:** Implement driver-side offline ring buffer and server-side batch ingestion endpoints for handling cellular dead spots.
- **Key Tasks:**
  1. Build `TelemetryBuffer` TypeScript class on the driver app (FIFO ring buffer capped at 20 pings / ~60s history).
  2. Implement network offline/online listener triggering automatic buffer queueing during disconnects.
  3. Implement `POST /api/v1/telemetry/batch-drain` endpoint on Fastify.
  4. Implement server-side LERP guard: extract latest coordinate for Redis `GEOADD` while routing older points exclusively to audit logs.
- **Deliverables & Definition of Done (DoD):**
  - Zero coordinate loss during simulated 60-second cellular disconnects.
  - Server preventing spatial rubber-banding on client map canvas during batch flushes.
- **Contract Mappings:** [06_resilience_and_failure_modes.md §3](https://github.com/Siddhu83/transport/docs/06_resilience_and_failure_modes.md#3-cellular-dead-zone-buffering--reconnection-protocol).

#### Sprint 9: Driver Kiosk UI & 1-Tap SOS Breakdown Interface
- **Objective:** Create a distraction-free, high-contrast night-mode kiosk UI for drivers with safety controls.
- **Key Tasks:**
  1. Design driver dashboard using high-contrast dark theme with 72x72px touch targets.
  2. Implement primary operational button: 2-second press-and-hold `[TRIGGER SOS BREAKDOWN]` with radial progress ring animation.
  3. Build 1-tap modal selector for stranded passenger bands (`<15`, `15-30`, `30-50`, `50+`) and failure reasons.
  4. Build active route shift binding interface (`busId` + `routeId` binding).
- **Deliverables & Definition of Done (DoD):**
  - Kiosk interface verified against touch target guidelines, preventing accidental pocket triggers.
  - Complete driver workflow from shift start to telemetry emission and breakdown trigger.
- **Contract Mappings:** [05_frontend_guidelines.md §5.2](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#52-driver-tracking-console-distraction-free-kiosk), [01_requirements_and_roles.md §3.2](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#32-driver-persona).

---

### 3.4 Phase 4: Emergency SOS Engine & Control Tower HUD

#### Sprint 10: In-Memory SOS Breakdown Engine & Radius Sweep Algorithm
- **Objective:** Implement the backend SOS incident controller and sub-millisecond Redis candidate vehicle matching algorithm.
- **Key Tasks:**
  1. Implement `POST /api/v1/sos/trigger` endpoint with Zod schema validation (`SosTriggerSchema`).
  2. Implement Prisma `SosIncident` database transaction creating an `OPEN` incident record.
  3. Implement `findCandidateReliefBuses()` function using Redis `GEOSEARCH buses:live FROMLONLAT <lng> <lat> BYRADIUS 5 KM ASC`.
  4. Filter candidates by querying `bus:<busId>:state` hashes to exclude disabled or offline vehicles.
- **Deliverables & Definition of Done (DoD):**
  - Sub-5ms proximity search returning ordered candidate relief buses within 5km of breakdown coordinates.
  - Database incident creation completing with state `OPEN`.
- **Contract Mappings:** [04_sos_and_dispatch_workflow.md §2](https://github.com/Siddhu83/transport/docs/04_sos_and_dispatch_workflow.md#2-emergency-trigger-contract-driverin-charge), [04_sos_and_dispatch_workflow.md §3](https://github.com/Siddhu83/transport/docs/04_sos_and_dispatch_workflow.md#3-candidate-matching--proximity-algorithm).

#### Sprint 11: Asynchronous BullMQ Queue & Multi-Channel Alert Pipeline
- **Objective:** Build background worker jobs for FCM/APNS push alerts, candidate driver notifications, and fallback SMS dispatch.
- **Key Tasks:**
  1. Setup BullMQ queue (`sos-incident-processing`) backed by Redis connection.
  2. Implement `sosWorker` process handling high-priority FCM/APNS push notifications with critical sound channel (`critical: 1`).
  3. Implement relief driver dispatch notifications targeting top candidate vehicles.
  4. Implement fallback SMS dispatch via Twilio API if incident remains unacknowledged after 180 seconds.
- **Deliverables & Definition of Done (DoD):**
  - Fastify event loop unblocked (returning `202 Accepted` to driver in \(< 200\text{ ms}\)).
  - Background worker processing notifications with exponential retry policies (3 attempts).
- **Contract Mappings:** [04_sos_and_dispatch_workflow.md §4](https://github.com/Siddhu83/transport/docs/04_sos_and_dispatch_workflow.md#4-background-notification-pipeline-bullmq-queue), [AGENT.md §1.4](https://github.com/Siddhu83/transport/AGENT.md#1-system-invariants--strict-rules-do-not-violate).

#### Sprint 12: Super Admin Incident Control Tower & Rerouting HUD
- **Objective:** Build the Super Admin split-canvas HUD for monitoring all fleet vehicles and authorizing 1-click relief diversions.
- **Key Tasks:**
  1. Implement Admin split-canvas dashboard: 360px vehicle roster sidebar + full-bleed MapLibre global canvas.
  2. Build SOS incident fly-to camera automation rendering pulsing red target rings and 5km perimeter circles around breakdowns.
  3. Implement candidate relief bus recommendation drawer sorted by calculated ETA.
  4. Build 1-click `[Authorize Diversion]` action pushing detours to selected relief drivers and resolving incidents (`POST /api/v1/sos/:id/resolve`).
- **Deliverables & Definition of Done (DoD):**
  - Fully interactive Control Tower HUD allowing 1-click rescue authorization.
  - Complete incident state machine lifecycle execution (`OPEN` \(\to\) `DISPATCHED` \(\to\) `RESOLVED`).
- **Contract Mappings:** [05_frontend_guidelines.md §5.3](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#53-super-admin-control-tower-incident-room-hud), [04_sos_and_dispatch_workflow.md §1](https://github.com/Siddhu83/transport/docs/04_sos_and_dispatch_workflow.md#1-incident-lifecycle-state-machine).

---

### 3.5 Phase 5: Student PWA, Resilience & Production Rollout

#### Sprint 13: Student Mobile PWA & Bottom Sheet UX Architecture
- **Objective:** Develop the Student Mobile PWA with offline caching, bottom sheet drawer, and live emergency broadcast overlays.
- **Key Tasks:**
  1. Build Student Mobile PWA with Service Worker static asset caching for offline resilience (`public/sw.js`).
  2. Implement native glassmorphism bottom drawer with 2 snap points (Collapsed 96px ETA card / Expanded route stop list) without third-party library bloat.
  3. Implement route stop visualizer highlighting completed stops, active vehicle location, and upcoming arrival timestamps.
  4. Implement emergency breakdown overlay banner displaying replacement bus details when assigned vehicle triggers SOS.
- **Deliverables & Definition of Done (DoD):**
  - Student PWA loading in < 1s on 4G cellular networks.
  - Live route progression visualization verified against student persona requirements.
  - Streamlined 3-tab layout (`Home`, `My Bus`, `Settings`) with zero third-party sheet dependencies; redundant public transit routes catalog view removed.
- **Contract Mappings:** [05_frontend_guidelines.md §5.1](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#51-student-mobile-pwa-bottom-sheet-architecture), [01_requirements_and_roles.md §3.1](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#31-student-persona).

#### Sprint 14: Dynamic Linear Route Manifest, Polyline Snapping & Stop Geofence Engine
- **Objective:** Build the backend spatial map-matching and geofence state engine to project live vehicle telemetry onto linear route sequences with dynamic ETA calculations.
- **Key Tasks:**
  1. Enhance RouteStop and Stop data models in Prisma with `distanceFromOriginKm` and `geofenceRadiusMeters` properties.
  2. Implement spatial snap-to-polyline algorithm projecting raw vehicle coordinates `(lat, lng)` to nearest route polyline index and calculating cumulative linear distance covered.
  3. Build 3-state Stop Geofence State Machine (`APPROACHING` \(\le 400\text{m}\), `AT_STOP` \(\le 50\text{m}\), `DEPARTED` \(> 100\text{m}\)) with departure timestamp tracking.
  4. Implement `GET /api/v1/routes/:id/manifest` and enrich SSE telemetry payload with live stop progression metadata (`currentStopOrder`, `nextStopName`, `etaSeconds`, `status`).
- **Deliverables & Definition of Done (DoD):**
  - Sub-3ms linear progress and ETA computation on active telemetry pings.
  - Zero database writes on the telemetry hot path; live route progression cached in Redis hash `bus:<busId>:progress`.
- **Contract Mappings:** [03_telemetry_and_realtime_protocol.md §2](https://github.com/Siddhu83/transport/docs/03_telemetry_and_realtime_protocol.md#2-ingestion-interface-contract-driver--backend), [02_system_architecture.md §2](https://github.com/Siddhu83/transport/docs/02_system_architecture.md#2-telemetry-processing-pipeline-the-hot-path).

#### Sprint 15: APSRTC-Style Linear Stop Sequence UI & Real-Time Sync
- **Objective:** Replace static and hardcoded stop components in the Student Portal and Driver Kiosk with live, synchronized linear route sequence visualizers.
- **Key Tasks:**
  1. In Student Portal `RideStatusSheet.tsx`: replace hardcoded mock stops (`STOPS_TIMELINE`) and mock next stop labels with dynamic `<LinearRouteManifest />`.
  2. Build animated Bus Glider indicator smoothly advancing down the vertical connector line between completed and upcoming stops based on live progress.
  3. In Driver Console `Card 2`: bind live stop sequence auto-advancing checkmarks upon geofence detection, with 1-tap manual override (`[Confirm Arrival]` / `[Skip Stop]`).
  4. Ensure end-to-end sync: when driver starts transit duty and enters a stop geofence, both Driver Console and Student Portal update simultaneously via SSE.
- **Deliverables & Definition of Done (DoD):**
  - Elimination of all hardcoded stop arrays in `RideStatusSheet.tsx` and `DRIVER_APP/src/App.tsx`.
  - Fluid vertical timeline visualization displaying accurate past departures, live en-route target, and arrival countdown.
- **Contract Mappings:** [05_frontend_guidelines.md §5.1](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#51-student-mobile-pwa-bottom-sheet-architecture), [05_frontend_guidelines.md §5.2](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#52-driver-tracking-console-distraction-free-kiosk).

---

### 3.6 Phase 6: Shift Continuity & Ephemeral QR Delegation Engine

#### Sprint 16: Delegated Ephemeral QR Session Engine & Security Contracts
- **Objective:** Provide secure, zero-PII delegation of driver duties to substitute drivers or bus in-charges via cryptographically sealed, single-use QR tickets and 4-hour max sessions with instant revocation.
- **Key Tasks:**
  1. Extend RBAC middleware and JWT payload schemas with `DELEGATED_DRIVER` role claims (`parentDriverId`, `parentDriverName`, `busId`, `routeId`, `delegateName`, `jti`).
  2. Implement `POST /api/v1/auth/delegation/create` with Redis 15-minute claim TTL (`delegation:ticket:<ticketId>`), high-entropy UUIDv4 ticket ID, and optional delegate metadata.
  3. Implement `POST /api/v1/auth/delegation/claim` using atomic `GETDEL` redemption to prevent replay attacks, issuing a strictly non-renewable 4-hour JWT.
  4. Implement `POST /api/v1/auth/delegation/revoke` and `GET /api/v1/auth/delegation/active`, blacklisting the session `jti` in Redis (`delegation:revoked:<jti>`).
  5. Integrate delegation session validation into `POST /api/v1/telemetry/ping` and `POST /api/v1/sos/trigger` hot paths, checking the Redis revocation blacklist and tagging SSE broadcast with `isDelegated: true` without querying PostgreSQL.
- **Deliverables & Definition of Done (DoD):**
  - Automated unit tests covering: single-use claim guarantees, 410 Gone for expired tickets, instant 401 Unauthorized upon revocation, and hot-path ping latency remaining $< 2\text{ms}$.
  - Zero database queries on the hot path for delegation validity or revocation checks.
- **Contract Mappings:** [01_requirements_and_roles.md §2.2](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#22-user-personas--functional-requirements), [03_telemetry_and_realtime_protocol.md §2](https://github.com/Siddhu83/transport/docs/03_telemetry_and_realtime_protocol.md#2-ingestion-interface-contract-driver--backend), [02_system_architecture.md §2](https://github.com/Siddhu83/transport/docs/02_system_architecture.md#2-telemetry-processing-pipeline-the-hot-path).

#### Sprint 17: Driver QR Delegation UI, QR Scanner/Deep-Link Portal & Admin HUD
- **Objective:** Deliver an intuitive, distraction-free shift handover interface in the Driver Console and a friction-free browser claim portal for relief drivers.
- **Key Tasks:**
  1. In `DRIVER_APP`: Build "Delegate Shift" card in Driver Console with duration selector (1–4 hrs), delegate name/phone input, dynamic QR code generator (`qrcode.react`), countdown progress bar, and "Share Link via WhatsApp" deep-link utility.
  2. In `DRIVER_APP`: Implement mobile-first claim route `/delegate?ticket=<id>` automatically claiming the ticket, persisting the 4-hour session into `localStorage`, and redirecting to the active driver console.
  3. In `DRIVER_APP`: Render high-visibility amber delegation HUD banner (*"Delegated Shift (Expires in 3h 48m) • Acting on behalf of Captain Raju"*) with 1-tap "End Shift & Release Bus" button.
  4. In Super Admin `ControlTower.tsx`: Display amber delegation status icon on fleet cards and enable 1-tap administrative revocation if unauthorized transmission is detected.
- **Deliverables & Definition of Done (DoD):**
  - Primary driver can generate delegation QR in $< 3$ seconds.
  - Substitute can scan or tap link to claim duty in $< 5$ seconds with zero password entry required.
  - Complete end-to-end telemetry propagation verified from delegated session to student live tracking canvas.
- **Contract Mappings:** [05_frontend_guidelines.md §5.2](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#52-driver-tracking-console-distraction-free-kiosk), [05_frontend_guidelines.md §5.3](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#53-control-tower-super-admin-fids-dashboard).

---

### 3.7 Phase 7: Spatial Safety & Off-Route Detour Detection Engine

#### Sprint 18: Off-Route Spatial Deviation Engine & Real-Time Detour Alerts
- **Objective:** Detect when vehicles diverge $> 300\text{m}$ from the designated route polyline for $> 45\text{ seconds}$, broadcast live detour warnings, pause inaccurate stop ETAs, and notify the Driver Console, Student Sheet, and Control Tower.
- **Key Tasks:**
  1. In `snapToPolyline` (`geofenceEngine.ts`): evaluate perpendicular divergence distance (`minDistKm * 1000`) and test against a 300-meter deviation threshold.
  2. Implement temporal detour state machine in Redis (`bus:<busId>:detour`) tracking initial divergence timestamp, sustained duration, and max deviation distance.
  3. Enforce spatial hysteresis: trigger `OFF_ROUTE / DEVIATED` status after 45s of sustained divergence; automatically recover to `NOMINAL` only when vehicle returns within $150\text{m}$ of the corridor (preventing status flicker at intersections).
  4. Enrich live SSE telemetry broadcast payload with `isOffRoute: boolean` and `deviationMeters: number`.
  5. In Driver Console: display prominent amber notification banner (*"⚠️ Off-Route Detour Detected (~420m away from corridor) • Stop ETAs Paused"*).
  6. In Student PWA (`RideStatusSheet.tsx` & `FleetCanvas.tsx`): display detour advisory notice (*"Vehicle is taking an alternate detour due to road conditions"*) and render an amber detour indicator on the map canvas.
  7. In Super Admin `ControlTower.tsx`: add `DETOUR` filter tab and visual detour badge on fleet roster.
- **Deliverables & Definition of Done (DoD):**
  - Sub-3ms hot path execution; zero PostgreSQL queries during detour tracking or recovery.
  - Automated unit tests proving: divergence $>300\text{m}$ for $<45\text{s}$ remains nominal; sustained divergence $>45\text{s}$ transitions to `DEVIATED`; returning within $150\text{m}$ restores nominal state.
- **Contract Mappings:** [03_telemetry_and_realtime_protocol.md §2](https://github.com/Siddhu83/transport/docs/03_telemetry_and_realtime_protocol.md#2-ingestion-interface-contract-driver--backend), [05_frontend_guidelines.md §5.1](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#51-student-mobile-pwa-bottom-sheet-architecture), [05_frontend_guidelines.md §5.2](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#52-driver-tracking-console-distraction-free-kiosk).

---

### 3.8 Phase 8: Dynamic Route & Stop Ingestion Engine (Visual Studio & KML/GPX)

#### Sprint 19: Route & Stop Ingestion Engine, KML/GPX Parsers & Scoped RBAC API
- **Objective:** Build backend services and scoped Fastify endpoints to ingest, validate, and persist routes and stops from visual studio payloads and Google My Maps `.kml` / `.gpx` files with strict role scoping.
- **Key Tasks:**
  1. **OSRM Route Connector Service (`routes.service.ts`):** Implement `fetchRoadPolyline(coordinates: [number, number][])` querying OpenStreetMap OSRM driving engine with local straight-line fallback to generate realistic road-following polylines without manual coordinates.
  2. **KML / GPX Geometry Parser (`routeParser.ts`):** Parse XML files to extract `<Placemark>` / `<wpt>` elements as sequential bus stops with names/descriptions and `<LineString>` / `<trkseg>` coordinates as the high-resolution route polyline.
  3. **Automated Distance & Time Pipeline:** Automatically compute cumulative `distanceFromOriginKm` via `snapToPolyline` and `estimatedMinutesFromStart` ($30\text{ km/h}$ average transit speed + $90\text{s}$ boarding dwell time per stop).
  4. **Fastify Endpoints (`routes.routes.ts`):**
     - `POST /api/v1/routes/studio`: Ingests stop array; runs OSRM road snapping, calculates metrics, and updates `Route`, `Stop`, and `RouteStop`.
     - `POST /api/v1/routes/import-file`: Accepts multipart `.kml` or `.gpx` upload; auto-extracts stops and polyline.
  5. **Role Scoping Guard:** Enforce that `SUPER_ADMIN` can configure routes for any vehicle or standalone routes, while `DRIVER` and `BUS_INCHARGE` can configure routes strictly for `user.assignedBusId` (rejecting cross-bus edits with HTTP 403).
  6. **Cache Invalidation:** Invalidate Redis route cache (`DEL route:<id>:manifest`) and notify SSE stream clients upon corridor updates.
- **Deliverables & Definition of Done (DoD):**
  - Sub-50ms KML/GPX parsing for corridors with up to 50 stops and 2,000 polyline points.
  - Zero manual polyline coordinates required; OSRM automatically resolves road curves.
  - Automated unit tests covering: KML/GPX parsing accuracy, OSRM curve generation, distance calculations, and 403 authorization rejections for unassigned buses.
- **Contract Mappings:** [01_requirements_and_roles.md §2.2](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#22-user-personas--functional-requirements), [02_system_architecture.md §2](https://github.com/Siddhu83/transport/docs/02_system_architecture.md#2-telemetry-processing-pipeline-the-hot-path), [03_telemetry_and_realtime_protocol.md §2](https://github.com/Siddhu83/transport/docs/03_telemetry_and_realtime_protocol.md#2-ingestion-interface-contract-driver--backend).

#### Sprint 20: Super Admin Interactive Route Studio & KML/GPX Importer (Web UI)
- **Objective:** Deliver a full-featured desktop web interface in the Admin Portal for creating, editing, and importing routes for any bus in the institution.
- **Key Tasks:**
  1. **Interactive Route Studio Canvas (`RouteStudio.tsx`):**
     - MapLibre GL JS vector canvas with road network basemap.
     - Landmark/place search autocomplete powered by Nominatim geocoder.
     - Click-to-place stop pins with 50m geofence boundary rings and editable stop names.
     - Sidebar stop list with drag-and-drop reordering that triggers real-time OSRM polyline re-routing.
  2. **KML / GPX File Dropzone:**
     - 1-click drag-and-drop file upload supporting Google My Maps `.kml` and standard `.gpx` files.
     - Pre-commit interactive preview: renders imported stops and polyline over the map canvas for administrative inspection before committing.
  3. **Bus Fleet Association Dropdown:**
     - Allows Super Admin to assign the generated route to any vehicle in the fleet (`BUS-101`, `BUS-102`, etc.) or save as a reusable corridor template.
  4. **Corridor Metrics Card:**
     - Live readout of total route mileage ($X\text{ km}$), stop count, and estimated complete corridor run duration.
- **Deliverables & Definition of Done (DoD):**
  - Super Admin can draft an atmost 20-stop corridor from landmark clicks in $< 60$ seconds.
  - 1-click Google My Maps KML import renders instant visual preview in $< 1$ second.
  - Clean responsive styling matching existing Royal Blue (`blue-500`) theme.
- **Contract Mappings:** [05_frontend_guidelines.md §5.3](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#53-control-tower-super-admin-fids-dashboard), [01_requirements_and_roles.md §3.3](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#33-super-admin-persona).

#### Sprint 21: Bus In-Charge & Driver Route Configuration Kiosk (Mobile PWA)
- **Objective:** Empower bus in-charges and drivers to configure or update their specific bus's route directly from their smartphone without requiring desktop computer access.
- **Key Tasks:**
  1. **Driver App "Configure Route" Action Card (`DRIVER_APP`):**
     - Add "Manage Bus Route" card in Driver Console header/quick actions, strictly pre-scoped to `user.assignedBusId`.
  2. **Mobile KML / GPX Upload Picker:**
     - Native file picker enabling in-charges to upload `.kml` or `.gpx` files received via WhatsApp or Google Drive.
     - Instant mobile preview sheet showing route name, total stops, and route summary.
  3. **Lightweight Mobile Map Studio:**
     - Touch-optimized map viewer allowing in-charges to tap to add boarding points, adjust geofences, or delete outdated stops.
  4. **1-Tap "Apply to My Bus":**
     - Commits changes, updates `assignedRouteId`, and restarts local `ForegroundTrackingDaemon` with the new polyline without logging out.
- **Deliverables & Definition of Done (DoD):**
  - Scoped security: Driver can only modify their assigned vehicle; attempting to target other buses is blocked on client and server.
  - Frictionless mobile upload flow completing in $< 10$ seconds.
  - Zero disruption to background tracking daemon upon route application.
- **Contract Mappings:** [05_frontend_guidelines.md §5.2](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#52-driver-tracking-console-distraction-free-kiosk), [01_requirements_and_roles.md §3.2](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#32-fleet-captain--driver-persona).

---

### 3.9 Phase 9: Frontend UX Polish, 404 Resilience, Skeletons & SEO/PWA Discoverability

#### Sprint 22: Aesthetic 404 Grace Page, Page Skeleton Loaders & Core SEO / PWA Metadata
- **Objective:** Eliminate layout shifts, handle dead-end routes gracefully with a branded 404 page, provide smooth skeleton states during map/route loads, and implement full SEO, social OpenGraph unfurls, and PWA discoverability.
- **Key Tasks:**
  1. **Aesthetic 404 Route Terminus Page (`NotFoundPage.tsx`):**
     - Add catch-all wildcard (`path="*"`) in `frontend/src/App.tsx`.
     - Dark obsidian transit styling with high-contrast amber/blue warning badges and themed iconography (*"Route Terminus • Corridor Not Found"*).
     - Direct navigation CTAs: *"Return to Live Radar"* (`/`), *"Control Tower"* (`/admin`), and *"Route Studio"* (`/admin/route-studio`).
     - Matching 404 handling in `DRIVER_APP` for malformed deep links.
  2. **Page Skeletons, Map Loading States & Code Splitting:**
     - Transit Radar pulsing radar loader over `FleetCanvas` while MapLibre GL JS loads tiles and styles (preventing jarring black/white flashes).
     - Route Studio and Control Tower skeleton loaders while initial telemetry and route catalogs synchronize.
     - Lazy-load page-level route components (`React.lazy` and `Suspense`) to minimize initial JavaScript bundle size.
  3. **Core SEO, OpenGraph Meta & JSON-LD Structured Data:**
     - Semantic HTML meta tags in `frontend/index.html` (title, description, canonical link, viewport with `viewport-fit=cover`).
     - Open Graph (`og:type`, `og:title`, `og:description`, `og:image`, `og:url`, `og:site_name`) and Twitter Card (`summary_large_image`) tags for rich social sharing cards on WhatsApp, Slack, and X.
     - Schema.org JSON-LD structured data declaring the college transit system as a `TransportationService` with geographical coverage.
     - Client-side dynamic document title hook (`useDocumentTitle`) synchronizing tab titles on route transitions (e.g. *"ANITS Transit • Live Fleet Radar"*, *"ANITS Transit • Control Tower"*, *"404 • Lost in Transit"*).
  4. **PWA Manifest, Favicons, robots.txt & sitemap.xml:**
     - Modern `manifest.webmanifest` with theme color `#0b0f17`, standalone display mode, navigation categories, and SVG / PNG icon definitions.
     - Production `robots.txt` permitting indexation of public transit pages while disallowing sensitive administrative endpoints.
     - Static `sitemap.xml` registering public entry points for search engines.
- **Deliverables & Definition of Done (DoD):**
  - Navigating to any invalid path (e.g. `/unknown-corridor`) smoothly renders `NotFoundPage` without unhandled console errors or broken navigation.
  - Zero layout shifts (CLS < 0.05) during map initialization and route manifest loading.
  - Validated Open Graph tags and JSON-LD schema using Google Rich Results / OpenGraph lint standards.
  - Lighthouse SEO & PWA audit score $\ge 95/100$.
- **Contract Mappings:** [05_frontend_guidelines.md §2](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#2-design-system--visual-hierarchy), [01_requirements_and_roles.md §4.2](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#42-reliability--availability).

---

### 3.10 Phase 10: Fleet Lifecycle, Bus CRUD & Crew Credential Provisioning (`✅ COMPLETED`)

#### Sprint 23: Schema Evolution (Dual Crew + Phone), Transactional Bus CRUD API & Credential Provisioning (`✅ COMPLETED`)
- **Objective:** Eliminate the single-user-per-bus schema limitation and implement `SUPER_ADMIN`-protected `/api/v1/buses` REST endpoints to create, read, update, and delete buses alongside simultaneous Driver and Bus In-Charge account provisioning and route binding.
- **Key Tasks:**
  1. **Prisma Schema Migration (`BACKEND/prisma/schema.prisma`):**
     - Add optional `phoneNumber` (`String?`) to the `User` model so real Driver and Bus In-Charge contact numbers persist in PostgreSQL instead of falling back to hardcoded strings.
     - Decouple crew relations on `Bus` and `User` (adding explicit `driverId` and `inchargeId` / separate `BusIncharge` relation and removing single-user `@unique` collision on `User.assignedBusId`) so a single bus can hold both an assigned `DRIVER` and an assigned `BUS_INCHARGE` simultaneously.
  2. **Transactional Fleet CRUD Service (`BACKEND/src/modules/buses/buses.service.ts` & `buses.schemas.ts`):**
     - `GET /api/v1/buses`: List all buses with search/status filters, returning `id`, `busNumber`, `licensePlate`, `capacity`, `status`, mapped `currentRoute` (`id`, `routeNumber`, `name`), assigned `driver`, and assigned `incharge`.
     - `GET /api/v1/buses/:id`: Fetch complete single-bus manifest including route and crew details.
     - `POST /api/v1/buses`: Execute an atomic `prisma.$transaction` creating the `Bus`, binding `currentRouteId` (generated from Route Studio), and optionally provisioning/linking `DRIVER` and `BUS_INCHARGE` accounts with `scrypt`-hashed credentials (`hashPassword`), `phoneNumber`, `assignedBusId`, and `assignedRouteId`.
     - `PATCH /api/v1/buses/:id`: Update bus details (`busNumber`, `licensePlate`, `capacity`, `status`), remap `currentRouteId`, reassign or update Driver / Bus In-Charge profiles, or reset basic crew passwords when supplied.
     - `DELETE /api/v1/buses/:id`: Safely decommission/delete a bus (detaching assigned users, preventing orphan active SOS incidents, and purging Redis hot-path keys `bus:<busId>:state`, `bus:<busId>:progress`, and `ZREM buses:live <busId>`).
  3. **RBAC Guards & Login/Telemetry Claim Sync (`buses.routes.ts`, `auth.routes.ts`, `telemetry.routes.ts`):**
     - Enforce `[authenticate, requireRoles(Role.SUPER_ADMIN)]` on all `/api/v1/buses` write operations (`POST`, `PATCH`, `DELETE`), and `[authenticate, requireRoles(Role.SUPER_ADMIN, Role.BUS_INCHARGE)]` on fleet listing endpoints.
     - Enrich `POST /api/v1/auth/login` and `GET /api/v1/auth/me` user payloads with assigned `bus` metadata (`busNumber`, `licensePlate`, `capacity`, `currentRouteId`, `routeNumber`, `routeName`, `phoneNumber`) so newly created drivers resolve real fleet data immediately on login.
- **Deliverables & Definition of Done (DoD):**
  - Database migration executes cleanly over existing seeded records (`100` buses, `51` routes) with zero data loss.
  - Automated integration tests covering: atomic bus + driver + in-charge creation, full `GET/PATCH/DELETE` bus CRUD lifecycle, `409 Conflict` duplicate plate/email checks, `403 Forbidden` guards for `DRIVER`/`STUDENT` tokens, and Redis state cleanup on bus deletion/route change.
- **Contract Mappings:** [01_requirements_and_roles.md §2](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#2-role-based-access-control-rbac-matrix), [01_requirements_and_roles.md §3.3](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#33-super-admin-persona), [02_system_architecture.md §2](https://github.com/Siddhu83/transport/docs/02_system_architecture.md#2-telemetry-processing-pipeline-the-hot-path).

#### Sprint 24: Super Admin Fleet Manager UI, Crew Credential Configurator & Live Route Studio Sync (`✅ COMPLETED`)
- **Objective:** Build the Super Admin Fleet Management portal (`Control Tower -> Fleet Manager`) for end-to-end Bus CRUD, interactive corridor assignment, and Driver / Bus In-Charge credential configuration, and replace static mock vehicle lists across the frontend.
- **Key Tasks:**
  1. **Fleet Management Page (`frontend/src/pages/admin/FleetManager.tsx` & `/admin/buses`):**
     - Protect `/admin/buses` inside `<ProtectedRoute allowedRoles={['SUPER_ADMIN']}>` and link it directly from `ControlTower.tsx` and `RouteStudio.tsx` sidebars.
     - Render searchable, status-filterable vehicle table (`ACTIVE`, `MAINTENANCE`, `INACTIVE`, `EMERGENCY`) showing bus number, plate, capacity, mapped route corridor, Driver name/email/phone, and In-Charge name/email/phone.
  2. **Unified "Add / Edit Bus & Crew" Drawer (`BusOnboardingModal.tsx`):**
     - **Vehicle Metadata:** `busNumber`, `licensePlate`, `capacity`, operational `status`.
     - **Route Association Picker:** Dynamic dropdown loaded from `GET /api/v1/routes` (including interactive map corridors like `Srikakulam-1`), with a direct shortcut to open `/admin/route-studio`.
     - **Driver Details & Basic Credentials:** Name, email, phone number, and initial/reset password input (with strong password generator + copy-credentials helper).
     - **Bus In-Charge Details & Basic Credentials:** Name, email, phone number, and initial/reset password input (or selector for existing `BUS_INCHARGE` accounts).
  3. **Safe Edit & Decommission Flows:**
     - Inline edit trigger opening the pre-populated drawer for `PATCH /api/v1/buses/:id`.
     - Confirmation modal for `DELETE /api/v1/buses/:id` showing assigned crew/active route impact prior to removal.
  4. **Dynamic Bus Sync in `RouteStudio.tsx` & `DRIVER_APP`:**
     - Replace the hardcoded `availableBuses` (`bus-101`..`bus-104`) array in `frontend/src/pages/admin/RouteStudio.tsx` with live vehicles fetched from `GET /api/v1/buses` (passing `AuthService.getAuthHeaders()`) so corridors bind to real database `Bus` UUIDs.
     - Update `DRIVER_APP/src/services/auth.ts` to hydrate `busNumber`, `licensePlate`, `routeName`, `routeNumber`, and `capacity` from the live login payload instead of static fallbacks.
- **Deliverables & Definition of Done (DoD):**
  - Super Admin can onboard a new bus, bind a Route Studio corridor, and configure Driver + Bus In-Charge credentials in a single flow in $< 45\text{ seconds}$.
  - Newly provisioned Driver credentials can immediately log into `DRIVER_APP`, display the exact assigned bus/route, and transmit live coordinates to `ControlTower.tsx`.
  - Zero hardcoded placeholder bus IDs remaining in `RouteStudio.tsx` or `DRIVER_APP`.
- **Contract Mappings:** [05_frontend_guidelines.md §5.3](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#53-control-tower-super-admin-fids-dashboard), [05_frontend_guidelines.md §5.2](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#52-driver-tracking-console-distraction-free-kiosk), [01_requirements_and_roles.md §3.3](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#33-super-admin-persona).

---

### 3.11 Phase 11: Native Android Foreground Service Engine, Doze Bypass & Dual-Mode APK (`🚧 IN PROGRESS`)

#### ✅ Completed (Phase 11A — Cloud APK Pipeline, Capacitor Wrapper & Runtime Server Switcher)
- [x] **Runtime Backend URL Switcher (`DRIVER_APP/src/config/api.ts`, `ServerConfigModal.tsx`, `DriverHeader.tsx`):** Dynamic getter-backed `ENDPOINTS` reading a `localStorage` override (`ats_backend_api_url`) over build-time `VITE_API_BASE_URL`, allowing installed APKs to point to any tunnel or deployed cloud host without rebuilding or reinstalling.
- [x] **Native Capacitor Geolocation & App Lifecycle (`trackingDaemon.ts`, `App.tsx`):** Integrated `@capacitor/geolocation` (`requestPermissions`, `watchPosition`, `getCurrentPosition`, `clearWatch`, `flushAndSyncNow`), `@capacitor/app` hardware back-button/resume/deep-link listeners (`backButton`, `appStateChange`, `appUrlOpen`), and `React.lazy` code splitting for `DelegateShiftModal` and `RouteConfigModal`.
- [x] **Android Network Permissions & GitHub Actions Cloud APK CI (`.github/workflows/build-driver-apk.yml`, `AndroidManifest.xml`):** Added `INTERNET` and `ACCESS_NETWORK_STATE` permissions; set up Ubuntu + Node 22 + Java 17 cloud Gradle workflow outputting downloadable `anits-driver-console-debug-apk` (`app-debug.apk`) artifacts with optional `api_base_url` dispatch input.

#### ✅ Completed (Phase 11B — Native Android Foreground `TrackingService` & Dual-Mode TypeScript Bridge)
- [x] **Native Android `TrackingService.java` (`DRIVER_APP/android/app/src/main/java/com/transitsystem/driver/TrackingService.java`):** Implemented Android 14+ Foreground Location Service (`foregroundServiceType="location"`, `transit_driver_tracking_channel`, `PARTIAL_WAKE_LOCK`) using `FusedLocationProviderClient` + `OkHttp` + `ConnectivityManager.NetworkCallback` + `SharedPreferences` 20-ping offline FIFO queue (`batch-drain`) + async `OFF_DUTY` cleanup beacon.
- [x] **Native Capacitor Plugin & Manifest (`DriverTelemetryPlugin.java`, `MainActivity.java`, `AndroidManifest.xml`):** Exposed `startService`, `stopService`, `updateState`, `flushNow`, `getStatus`, `checkBatteryOptimization`, and real `Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` Doze bypass; CI builds verified APK (`3a57f17`) with `play-services-location` and `okhttp` on Node 24-ready GitHub Actions (`checkout@v6`, `setup-node@v5`, `setup-java@v5`, `upload-artifact@v7`).
- [x] **Dual-Mode TypeScript Switch (`nativeBridge.ts`, `batteryOptimization.ts`, `trackingDaemon.ts`, `App.tsx`):** Automatically delegates telemetry & battery checks to `DriverTelemetry` on Android APKs while preserving Web Worker + PWA execution on mobile browsers.

#### ✅ Completed (Phase 11C & Field Reliability — Mobile UX Polish, Clock Sync & GPS Readiness)
- [x] **Connectivity Recovery & Native Keep-Awake (`trackingDaemon.ts`, `DriverTelemetryPlugin.java`, `nativeBridge.ts`):** Added `@capacitor/network` (`networkStatusChange`) to detect cellular/Wi-Fi drops and trigger immediate offline buffer drain, plus native `FLAG_KEEP_SCREEN_ON` (`DriverTelemetry.setKeepAwake`) during active duty shifts.
- [x] **Haptic Feedback & Dark Status Bar (`haptics.ts`, `App.tsx`):** Integrated `@capacitor/haptics` (with `navigator.vibrate` browser fallback) across passenger counters, shift start/stop, SOS hold completion, and SOS submission, alongside `@capacitor/status-bar` dark `#0a0e14` styling.
- [x] **Android App Links & Custom Scheme (`assetlinks.json`, `vercel.json`, `AndroidManifest.xml`):** Added `anitsdriver://delegate` custom URI deep linking and `public/.well-known/assetlinks.json` (excluded from Vercel SPA rewrites) for handover links.
- [x] **Signed Release `.apk` & `.aab` Pipeline (`.github/workflows/build-driver-apk.yml`):** Added ProGuard keep rules (`-keep class com.transitsystem.driver.** { *; }`), `version_code`/`version_name` dispatch inputs, and conditional `assembleRelease` / `bundleRelease` signing when `ANDROID_KEYSTORE_*` repository secrets are set.
- [x] **Field-Test Clock Drift, GPS Readiness & Mobile Cleanup:** Added `/healthz` `serverTimestamp` + `X-Server-Time` auto-calibration on 400 drift (`trackingDaemon.ts`), Uber/Rapido-style startup location & GPS readiness flow (`GpsReadinessBanner.tsx`, `DriverTelemetryPlugin.java`), 100m indoor/A-GPS accuracy threshold, and removed legacy browser fullscreen toggles in favor of native safe-area sizing.

#### 📋 Remaining Hardware Validation
- [ ] **Real-Device Lock-Screen Endurance & Signing Keys:** Run a 10+ minute screen-locked Doze Mode + Airplane Mode drain test on a physical Android phone, and add `ANDROID_KEYSTORE_*` GitHub secrets + release SHA-256 fingerprint in `assetlinks.json` when ready for Play Store / fleet release distribution.

#### Sprint 25: Android Gradle Scaffolding, Native Foreground `TrackingService` & Battery Exemption Plugin (✅ Core Implemented)
- **Objective:** Replace browser-bound JS timers in Android APK mode with a native Kotlin `ForegroundService` (`FusedLocationProviderClient` + `OkHttp` + `PARTIAL_WAKE_LOCK`) so location telemetry survives screen lock, app minimization, and Android Doze Mode.
- **Key Tasks:**
  1. **Capacitor Android Gradle Workspace Scaffolding:**
     - Initialize full Android Gradle wrapper, `build.gradle`, `MainActivity.kt`, and `strings.xml` inside `DRIVER_APP/android/`.
     - Preserve & verify permissions in `AndroidManifest.xml`: `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`, `WAKE_LOCK`, `POST_NOTIFICATIONS`, and `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.
     - Add `com.google.android.gms:play-services-location` and `com.squareup.okhttp3:okhttp` dependencies, plus network security config for production HTTPS and local LAN Wi-Fi HTTP testing.
  2. **Native Kotlin `TrackingService.kt` (`ForegroundService` Engine):**
     - Create `transit_driver_tracking_channel` (`IMPORTANCE_LOW`) notification channel and invoke `startForeground()` immediately in `onStartCommand()`.
     - Acquire `PowerManager.PARTIAL_WAKE_LOCK` during active shifts (`ON_DUTY`) to prevent CPU suspension on screen lock.
     - Poll hardware GPS via `FusedLocationProviderClient` (`PRIORITY_HIGH_ACCURACY`, 5,000ms interval) and post `TelemetryPingData` directly to `POST /api/v1/telemetry/ping` using native `OkHttpClient` on a background executor thread.
     - Persist shift config (`busId`, `routeId`, `authToken`, `apiEndpoint`, `batchDrainEndpoint`, `passengerCount`, `isEmergency`) in `SharedPreferences` so pings continue even if the WebView UI is evicted.
     - Implement a 20-ping native offline FIFO queue in `SharedPreferences` that drains via `POST /api/v1/telemetry/batch-drain` on `ConnectivityManager.NetworkCallback` restoration, and emit an `OFF_DUTY` beacon upon `stopService`.
  3. **Custom Capacitor Bridge (`DriverTelemetryPlugin.kt`):**
     - Register plugin in `MainActivity.kt` exposing `startService`, `stopService`, `updateState`, `getStatus`, `checkBatteryOptimization`, and `requestBatteryExemption`.
     - Trigger native Android `Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` intent directly instead of third-party stub settings.
- **Deliverables & Definition of Done (DoD):**
  - Clean Gradle compilation (`assembleDebug`) with zero manifest or permission conflicts.
  - Persistent status-bar notification stays pinned whenever shift is active; GPS pings continue firing every 5 seconds inside native Kotlin even when screen is locked or WebView is backgrounded.
- **Contract Mappings:** [06_resilience_and_failure_modes.md §2](https://github.com/Siddhu83/transport/docs/06_resilience_and_failure_modes.md#2-android-doze-mode--background-survival), [03_telemetry_and_realtime_protocol.md §2](https://github.com/Siddhu83/transport/docs/03_telemetry_and_realtime_protocol.md#2-ingestion-interface-contract-driver--backend).

#### Sprint 26: TypeScript Dual-Mode Bridge, APK Distribution Pipeline & Real-Device Doze Validation
- **Objective:** Connect `DRIVER_APP` React services cleanly to the native Android plugin via `Capacitor.isNativePlatform()` while preserving full Browser/PWA execution for relief drivers, package the installable APK, and verify lock-screen survival on physical Android hardware.
- **Key Tasks:**
  1. **Typed Native Capacitor Interface (`DRIVER_APP/src/services/nativeBridge.ts`):**
     - Define TypeScript contracts for `DriverTelemetryPlugin` via `registerPlugin('DriverTelemetry')`.
  2. **Battery Exemption Bridge Update (`batteryOptimization.ts`):**
     - Replace missing `NativeSettings` stub with direct calls to `DriverTelemetry.checkBatteryOptimization()` and `DriverTelemetry.requestBatteryExemption()`.
  3. **Dual-Mode Daemon Switch (`trackingDaemon.ts`):**
     - Branch cleanly at runtime:
       - **Native Android APK (`Capacitor.isNativePlatform() && getPlatform() === 'android'`):** Delegate `startTracking`, `stopTracking`, `updatePassengerCount`, and `setEmergencyStatus` to `DriverTelemetry`; hydrate React HUD state via `getStatus()` on `visibilitychange` + 1s interval; skip JS Web Worker timers & browser geolocation to eliminate duplicate pings.
       - **Browser / PWA (`!isNative`):** Keep existing Web Worker `backgroundTimer` + `navigator.geolocation` + Screen Wake Lock path intact for Chrome/Safari relief driver QR links.
  4. **APK Packaging & Real-Device Validation Matrix:**
     - Run `npm --prefix DRIVER_APP run build` + `npx cap sync android` + `./gradlew assembleDebug` / `assembleRelease` to produce downloadable `anits-driver.apk`.
     - Execute physical Android device verification: 10+ minute screen-locked Doze Mode ping continuity, Airplane Mode 30s native offline ring-buffer drain check, and Chrome PWA regression check.
- **Deliverables & Definition of Done (DoD):**
  - Installable `anits-driver.apk` passes 10-minute locked-screen Doze Mode endurance test with zero dropped telemetry windows.
  - Web PWA URL works seamlessly in mobile Chrome for temporary delegated drivers without native errors.
- **Contract Mappings:** [05_frontend_guidelines.md §5.2](https://github.com/Siddhu83/transport/docs/05_frontend_guidelines.md#52-driver-tracking-console-distraction-free-kiosk), [06_resilience_and_failure_modes.md §3](https://github.com/Siddhu83/transport/docs/06_resilience_and_failure_modes.md#3-cellular-dead-zones--batch-drain-protocol).

---

### 3.12 Phase 12: System Hardening, Cloud Deployment, Stress Testing & Production Rollout (`✅ V1 COMPLETE`)

> **Delivered in Version 1:**
> - **Hardening (`Sprint 27`):** Sliding-window `CircuitBreaker` (`redisCircuitBreaker`, `dbCircuitBreaker`, HTTP `503` + `Retry-After`), `5,000ms` Prisma query timeout (`runWithTimeout` via `$extends`), `SlidingWindowRateLimiter`, Fastify global error handler, graceful `SIGINT`/`SIGTERM` shutdown, and `/healthz` + `/readyz` probes.
> - **Production Cloud & Verification (`Sprint 28`):** Live free-tier cloud deployment (`Cloudflare Workers`, `Render`, `Aiven PostgreSQL + Valkey`), multi-package GitHub Actions CI (`ci.yml`), and `BACKEND/src/scripts/loadTest.ts` (`npm run loadtest`) verifying 100-bus telemetry concurrency `< 200ms`.

#### Sprint 27: System Hardening, Circuit Breakers & Health Probes
- **Objective:** Enforce infrastructure resilience, database statement timeouts, circuit breaker fallbacks, and health checks.
- **Key Tasks:**
  1. Implement Fastify circuit breakers tripping at \(> 50\%\) failure rate within 10s window (returning HTTP 503).
  2. Enforce Prisma 5,000ms query statement timeout middleware across all database queries.
  3. Implement `/healthz` liveness and `/readyz` readiness endpoints checking Redis ping and PostgreSQL connection pool.
  4. Implement API rate limiting and global error handlers preventing Node process crashes.
- **Deliverables & Definition of Done (DoD):**
  - Application gracefully returning 503 during simulated Redis or Database outages without dumping stack traces.
  - Health probes integrated for Docker container orchestrator monitoring.
- **Contract Mappings:** [06_resilience_and_failure_modes.md §4](https://github.com/Siddhu83/transport/docs/06_resilience_and_failure_modes.md#4-database--cache-circuit-breakers), [06_resilience_and_failure_modes.md §5](https://github.com/Siddhu83/transport/docs/06_resilience_and_failure_modes.md#5-health-probes--disaster-triage-matrix).

#### Sprint 28: End-to-End Stress Testing, Security Audit & Production Launch
- **Objective:** Conduct high-throughput load testing, security penetration testing, 5-bus pilot field test, and deploy to production environment.
- **Key Tasks:**
  1. Conduct K6 load test simulating 100 concurrent drivers emitting telemetry at 2-second intervals while 2,000 student SSE streams run concurrently.
  2. Verify performance metrics: telemetry fanout \(< 200\text{ ms}\), Redis write latency \(< 2\text{ ms}\), and client 60 FPS frame rate.
  3. Perform security audit verifying JWT signature validation, payload tamper prevention, and TLS 1.3 encryption.
  4. Conduct 5-bus live field trial on campus and execute final deployment to Cloudflare Edge + VPS Nginx + Supabase Managed DB.
- **Deliverables & Definition of Done (DoD):**
  - Load test results proving system stability under peak load without database write contention.
  - Live production deployment running 60–100 operational buses serving 2,000+ students.
- **Contract Mappings:** [01_requirements_and_roles.md §4](https://github.com/Siddhu83/transport/docs/01_requirements_and_roles.md#4-non-functional-requirements-nfrs), [02_system_architecture.md §5](https://github.com/Siddhu83/transport/docs/02_system_architecture.md#5-network--deployment-topology).

---

## 4. Sprint Dependency Mapping Matrix

```
[Sprint 1: Infra & Docker] ──▶ [Sprint 2: Data Schemas & Auth] ──▶ [Sprint 3: Redis Telemetry Ingestion]
                                                                                │
  ┌─────────────────────────────────────────────────────────────────────────────┘
  ▼
[Sprint 4: SSE Fanout Engine] ──▶ [Sprint 5: WebGL Map Canvas] ──▶ [Sprint 6: LERP Math Engine]
                                                                                │
  ┌─────────────────────────────────────────────────────────────────────────────┘
  ▼
[Sprint 7: Android Foreground Service] ──▶ [Sprint 8: Cellular Ring Buffer] ──▶ [Sprint 9: Driver Kiosk UI]
                                                                                           │
  ┌────────────────────────────────────────────────────────────────────────────────────────┘
  ▼
[Sprint 10: In-Memory SOS Match] ──▶ [Sprint 11: BullMQ Alerts Pipeline] ──▶ [Sprint 12: Admin Control Tower]
                                                                                           │
  ┌────────────────────────────────────────────────────────────────────────────────────────┘
  ▼
[Sprint 13: Student PWA Bottom Sheet] ──▶ [Sprint 14: Stop Geofence Engine] ──▶ [Sprint 15: APSRTC Linear UI Sync]
                                                                                           │
  ┌────────────────────────────────────────────────────────────────────────────────────────┘
  ▼
[Sprint 16: QR Delegation Engine] ──▶ [Sprint 17: Driver UI & Claim Portal]
                                                   │
  ┌────────────────────────────────────────────────┘
  ▼
[Sprint 18: Off-Route Detour Engine]
         │
  ┌──────┘
  ▼
[Sprint 19: Route Ingestion & KML/GPX API] ──▶ [Sprint 20: Admin Map Studio (Web)] ──▶ [Sprint 21: Driver Route Kiosk (Mobile)]
                                                                                                    │
  ┌─────────────────────────────────────────────────────────────────────────────────────────────────┘
  ▼
[Sprint 22: UX Polish, 404 & SEO/PWA] ──▶ [Sprint 23: Bus CRUD & Dual Crew API] ──▶ [Sprint 24: Fleet Manager & Route Sync]
                                                                                                      │
  ┌───────────────────────────────────────────────────────────────────────────────────────────────────┘
  ▼
[Sprint 25: Kotlin Foreground Service] ──▶ [Sprint 26: Dual-Mode Bridge & APK]
                                                      │
  ┌───────────────────────────────────────────────────┘
  ▼
[Sprint 27: Circuit Breakers & Health Probes] ──▶ [Sprint 28: Stress Testing & Production Launch]
```

### Technical Component Mapping Matrix

| Sprint | Dependent On | Primary Modules Created / Modified | Artifact Contracts Enforced | Risk Level |
| :---: | :--- | :--- | :--- | :---: |
| **Sprint 1** | None | `src/index.ts`, `docker-compose.yml`, `prisma/schema.prisma` | AGENT §2, Arch §5 | Low |
| **Sprint 2** | Sprint 1 | `src/modules/auth/*`, `prisma/migrations/*` | Req §2, Req §3 | Medium |
| **Sprint 3** | Sprint 2 | `src/modules/telemetry/ingest.ts`, `src/infrastructure/redis.ts` | Protocol §2, AGENT §1.1 | High |
| **Sprint 4** | Sprint 3 | `src/modules/telemetry/stream.ts`, `src/services/sseHub.ts` | Protocol §4, Arch §2 | High |
| **Sprint 5** | Sprint 4 | `frontend/src/components/map/FleetCanvas.tsx` | Frontend §2, Frontend §3 | Medium |
| **Sprint 6** | Sprint 5 | `frontend/src/hooks/useLerpMovement.ts`, `useTelemetryStream.ts` | Frontend §4, Frontend §6 | Medium |
| **Sprint 7** | Sprint 2 | `android/app/src/main/AndroidManifest.xml`, `TrackingService.java` | Resilience §2 | High |
| **Sprint 8** | Sprint 3, 7 | `src/services/telemetryBuffer.ts`, `POST /telemetry/batch-drain` | Resilience §3 | Medium |
| **Sprint 9** | Sprint 7, 8 | `frontend/src/pages/driver/Console.tsx` | Frontend §5.2, Req §3.2 | Low |
| **Sprint 10** | Sprint 3 | `src/modules/sos/trigger.ts`, `src/services/proximity.ts` | SOS §2, SOS §3 | High |
| **Sprint 11** | Sprint 10 | `src/queues/sosQueue.ts`, `src/workers/sosWorker.ts` | SOS §4, AGENT §1.4 | Medium |
| **Sprint 12** | Sprint 6, 11 | `frontend/src/pages/admin/ControlTower.tsx` | Frontend §5.3, SOS §1 | Medium |
| **Sprint 13** | Sprint 6 | `frontend/src/components/mobile/RideStatusSheet.tsx`, `public/sw.js` | Frontend §5.1, Req §3.1 | Low |
| **Sprint 14** | Sprint 3, 13 | `src/modules/routes/manifest.ts`, `src/services/geofenceEngine.ts` | Protocol §2, Arch §2 | High |
| **Sprint 15** | Sprint 14 | `RideStatusSheet.tsx`, `DRIVER_APP/src/App.tsx` (Card 2) | Frontend §5.1, Frontend §5.2 | Medium |
| **Sprint 16** | Sprint 2, 3 | `src/modules/auth/delegation.routes.ts`, `redis.ts` | Req §2.2, Protocol §2 | Medium |
| **Sprint 17** | Sprint 16 | `DRIVER_APP/src/pages/DelegatePortal.tsx`, `Console.tsx` | Frontend §5.2, Frontend §5.3 | Medium |
| **Sprint 18** | Sprint 3, 14 | `src/services/geofenceEngine.ts`, `RideStatusSheet.tsx` | Protocol §2, Frontend §5.1 | Medium |
| **Sprint 19** | Sprint 2, 14 | `src/modules/routes/routes.service.ts`, `src/services/routeParser.ts` | Req §2.2, Protocol §2 | Medium |
| **Sprint 20** | Sprint 19 | `frontend/src/pages/admin/RouteStudio.tsx`, `ControlTower.tsx` | Frontend §5.3, Req §3.3 | Medium |
| **Sprint 21** | Sprint 19 | `DRIVER_APP/src/components/RouteConfigModal.tsx`, `App.tsx` | Frontend §5.2, Req §3.2 | Medium |
| **Sprint 22** | Sprint 5, 13 | `NotFoundPage.tsx`, `PageLoader.tsx`, `index.html`, `manifest.json` | Frontend §2, Req §4.2 | Low |
| **Sprint 23** | Sprint 2, 19 | `prisma/schema.prisma`, `src/modules/buses/*`, `src/modules/auth/*` | Req §2, Req §3.3, Arch §2 | Medium |
| **Sprint 24** | Sprint 20, 23 | `FleetManager.tsx`, `BusOnboardingModal.tsx`, `RouteStudio.tsx`, `DRIVER_APP/src/services/auth.ts` | Frontend §5.3, Frontend §5.2 | Medium |
| **Sprint 25** | Sprint 7, 8 | `DRIVER_APP/android/.../TrackingService.kt`, `DriverTelemetryPlugin.kt` | Resilience §2, Protocol §2 | High |
| **Sprint 26** | Sprint 25 | `nativeBridge.ts`, `trackingDaemon.ts`, `batteryOptimization.ts`, APK | Frontend §5.2, Resilience §3 | High |
| **Sprint 27** | Sprint 3, 11 | `src/infrastructure/circuitBreaker.ts`, `src/modules/health/*` | Resilience §4, Resilience §5 | High |
| **Sprint 28** | All (1–27) | `tests/load/k6-telemetry.js`, Deployment configs | Req §4, Arch §5 | Critical |

---

## 5. Architectural Invariants Validation Checklist

Before declaring any sprint milestone complete, engineering teams must verify code against these mandatory invariants:

- [x] **Zero Database Writes on Hot Path:** Telemetry ingestion emits zero PostgreSQL queries. Coordinates route strictly to Redis memory (`GEOADD buses:live`).
- [x] **Zero HTML DOM Markers:** All map canvas vehicle updates render via MapLibre GL JS WebGL Symbol Layers (`map.getSource('buses').setData()`).
- [x] **Fastify Event Loop Protection:** All SOS notification side-effects (APNS, FCM, Twilio SMS) run asynchronously inside BullMQ workers.
- [ ] **Connection Pool Isolation:** Prisma database connections pass through Supavisor port `6543` with `connection_limit=10` (target for production cloud deployment).
- [x] **Mobile Background Survival (Code Complete; Field Endurance Pending):** Driver tracking daemon runs as an Android 14+ Foreground Service (`location` type) via native Java `TrackingService.java`, `DriverTelemetryPlugin.java`, and `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` Doze exemption (physical 10+ minute lock-screen field endurance verification remaining).
- [x] **Tabular Figures for Telemetry Metrics:** Numerical UI text uses unified Poppins styling with `tabular-nums` to prevent layout shifts.
