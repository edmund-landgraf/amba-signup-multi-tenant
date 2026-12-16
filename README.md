# AMBA Signup Play

Community-hosted signup and session pages for tabletop adventures.

This repo contains a copied AMBA signup core plus a new multi-tenant harness. All implementation work happens here; `amba-test` is reference/source only. The core was last refreshed from `amba-test` at `502c9a2` (16 Sep 2026).

## MVP

- hostname-resolved communities
- community-scoped users and roles
- host/GM accounts via email/password, with Google auth stubbed for later setup
- players can sign up without creating an account; per-sheet player email passwords are stubbed and default off
- up to three signup sheets per authenticated GM
- public adventure URLs shaped as `/{userId}/{adventureId}/...`
- Signup and Session always on
- optional VTT, Character, Combat, Questionnaire, Feedback, Uploads, AMBA, Discord, Videos, and one Custom page
- AMBA-connected or manual adventure setup
- GM page editing and session time management
- member voting and questionnaire responses
- one seed super admin for the super-admin panel
- community setting for open hosting vs approval-required hosting
- approval table for pending host requests, with preview always available to owner/super admin
- super-admin campaign status tab across all GMs, with player counts and signup status
- community super-admin user/status APIs
- JSON runtime that mirrors the target Postgres tables
- PostgREST v16 schema/RLS starter contract in `db/schema.sql`

## Run

```bash
npm start
```

Open `http://localhost:3010`.

Hosts/GMs create or log into an account with email/password. Google auth is intentionally stubbed until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are configured. SMTP and POP3 settings are represented in `.env.example`, but actual mail send/retrieval integration is not wired yet.

`npm run start:core` still runs the copied original core server for comparison inside this repo.

## Seeded Hosts

- `localhost` -> Amba Play
- `amba-play.unwhelm.online` -> Amba Play
- `amba-test.unwhelm.online` -> Amba Test
- `cg-play.unwhelm.online` -> Chaos Goblins

Only the `SUPER_ADMIN_SEED` email receives `super_admin` automatically in the MVP JSON store. A community can select Self serve so GMs manage their signups fully themselves and go live immediately, or require super-admin approval before a host request goes live.







