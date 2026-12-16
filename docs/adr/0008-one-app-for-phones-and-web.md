# 0008. One web app for Android, iOS and the browser, store apps later

- Status: proposed
- Date: 2026-12-11

## Context

Riders and drivers use Android and iPhone, often on weak mobile data. Store apps are wanted
later. A public website is not needed yet.

## Decision

- Build one responsive web app (`apps/web`) and ship it as an installable PWA now: web manifest,
  PNG and maskable icons, iOS home-screen metadata, safe-area padding for notches and home bars,
  and a small offline worker so the bus network still works with no signal.
- Navigation is the same three places everywhere: Taxi, Bus, For drivers (taxi first, buses on their own tab). On phones
  and tablets they are tabs along the bottom, as in a native app. From laptop width they move to
  the top.
- Store apps later wrap this app instead of rewriting it: a Trusted Web Activity (Bubblewrap) on
  Android and a Capacitor shell on iOS and Android. Both need a hosted HTTPS address.
- Business rules stay in `packages/domain`, which has no browser or server code, so a native
  client could reuse it.
- Nothing is deployed by this change. The public website and the hosting choice wait.

## Consequences

- No store fees or review cycle until we want them. iOS home-screen apps have limits (for
  example, no background location), which matters for the ride-sharing screens in ADR 0007; a
  native shell may be needed before those ship.
- The offline worker caches pages it has seen. It never caches non-GET requests or `/api/`, so
  booking and payments will always use the network.
- Store listings need an address, signing keys and a privacy policy. Those are not invented here.
