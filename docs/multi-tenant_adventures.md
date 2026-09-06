# Multi-Tenant Adventures

This document is the implementation guide for the AMBA Signup Play MVP. The original AMBA signup app has been copied into this repo as the core offering; all tenant work lives here.

## Gap Analysis

Current copied core:

- one Node process
- flat static pages
- JSON runtime under `data/runtime/`
- one default adventure model
- email login and profile handles
- fixed navigation
- GM setup/admin screens
- signup grid, times, votes, questionnaire, WG extras, promote, Discord, feedback, markdown editing helpers

MVP target:

- community resolved by hostname
- community-scoped host/GM users and roles
- accountless public player signup with display name and optional email
- up to three signup sheets per signup creator in v1
- public URLs as `/{userId}/{adventureId}/...`
- Signup and Session always available
- optional Videos, Discord, AMBA, Questionnaire, Feedback, Uploads, VTT, Character, Combat, and one Custom page
- AMBA connect or manual setup on every community
- one seed super admin for the super-admin panel
- host approval mode: self serve lets GMs manage their signups fully themselves and go live immediately; approval-required sends host requests to the super-admin approval table
- preview URLs are always available to the owner and super admin
- role-gated GM and super-admin APIs
- JSON-backed runtime now, Postgres/PostgREST contract next

## Terms

| Term | Meaning |
| --- | --- |
| Community | Tenant and hostname owner. |
| User | Logged-in person in one community. |
| Adventure | Hosted signup/session container. Campaign is a synonym for now. |
| Host slot | V1 quota: up to three signup sheets per signup creator. |
| GM / signup admin | User with `signup_creator`; manages their adventure. |
| Super admin | Community operator; manages users, roles, branding, and signup policy. |

## Host Binding

The gateway resolves the community from `Host`:

- `localhost` and `127.0.0.1` -> `amba-play`
- `amba-play.unwhelm.online` -> `amba-play`
- `amba-test.unwhelm.online` -> `amba-test`
- `cg-play.unwhelm.online` -> `chaos-goblins`

This is symmetric: AMBA-hosted URLs and other community URLs run the same product model.

## Adventure Setup

Each adventure supports:

- `manual`: title, hook, pages, and tool links are entered directly.
- `connect`: AMBA module id and URLs are stored for one-way module ingest.

AMBA identity binding is out of scope for v1.

## Auth

Hosts/GMs must authenticate before creating or managing an adventure. The MVP supports email/password registration and login using a PBKDF2 password hash. Google auth is present as a route/UI stub and should be completed once OAuth credentials are available.

Players do not need accounts to sign up. Public signup and questionnaire submissions create guest player rows with a display name and optional email, scoped to the adventure/community. Each GM can optionally require a password when a player uses email on that signup sheet; the default is off, and handles remain passwordless.

SMTP and POP3 configuration keys are represented in `.env.example`; actual mail delivery and mailbox polling remain integration work.

## Roles

Roles are community scoped:

- `member`
- `signup_creator`
- `super_admin`

Only the `SUPER_ADMIN_SEED` email receives `super_admin` automatically in the JSON MVP. The old site-wide admin password should not be used for tenant APIs.

## Runtime Data

The MVP store is `data/runtime/tenants.json`, shaped like the target tables:

- `communities`
- `users`
- `adventures`
- `times`
- `signups`
- `votes`
- `questionnaires`
- `questionnaireResponses`
- `pages`
- `pageTemplates`
- `files`
- `toolBindings`

## PostgREST V16

Production target is Postgres plus PostgREST v16 behind the Node gateway.

Reference: https://docs.postgrest.org/en/v16/

Node remains in front for:

- auth cookie to short-lived PostgREST JWT exchange
- login/vote/questionnaire/upload rate limits
- quota checks before DB/storage writes
- validation of signup/questionnaire/page settings
- binary upload streams
- AMBA fetch/scrape/module ingest
- OAuth callbacks
- Discord widget and provider-specific integrations
- static hosting

See `db/schema.sql` for tables and RLS starter policy.

## MVP APIs

- `GET /api/community`
- `GET /api/auth/config` for host auth, Google, SMTP, and POP3 readiness
- `POST /api/auth/register` for host/GM email-password registration
- `POST /api/auth/login` for host/GM email-password login
- `GET /api/auth/google` and `POST /api/auth/google/callback` as Google auth stubs until credentials are configured
- `POST /api/login` compatibility alias for host registration during the MVP
- `POST /api/logout`
- `GET /api/me`
- `GET /api/my/signup-sheets` for a GM-owned signup sheet grid`r`n- `GET /api/adventures`
- `POST /api/adventures`
- `GET /api/{userId}/{adventureId}/state`
- `PATCH /api/{userId}/{adventureId}/settings`
- `POST /api/{userId}/{adventureId}/times`
- `POST /api/{userId}/{adventureId}/votes`
- `GET /api/{userId}/{adventureId}/questionnaire`
- `PUT /api/{userId}/{adventureId}/questionnaire`
- `POST /api/{userId}/{adventureId}/questionnaire/responses`
- `GET /api/{userId}/{adventureId}/pages/{slot}`
- `PATCH /api/{userId}/{adventureId}/pages/{slot}`
- `GET /api/super/users`
- `PATCH /api/super/users/{userId}/roles`
- `GET /api/super/adventure-status` with GM, campaign status, player totals, slot status, and each signup status
- `PATCH /api/super/community` for `hostApprovalMode` and community settings
- `PATCH /api/super/adventures/{adventureId}/approval` to approve or reject pending host requests

## Pages And Tools

Signup and Session are always on. Tool slots always render when enabled, even when no deep provider pack exists. A copied template gives players instructions and links; the GM edits their copy.

WG is the first rich provider pack conceptually. Pathbuilder and other providers work as templated link pages first.

Custom pages are stored as a list but limited by quota to one page per adventure in v1.

## Build Order Implemented In MVP

1. Copied the existing AMBA signup app into this repo.
2. Added `tenant-server.js` as the gateway/harness.
3. Added `lib/tenant-store.js` as the JSON-backed data plane.
4. Added `public/tenant-app.js` and `public/tenant.css` for the MVP UI.
5. Added `db/schema.sql` for the PostgREST migration contract.

## Later

- move `tenants.json` into Postgres
- bind PostgREST privately behind the gateway
- port the copied admin tab UX into the scoped GM screens
- enrich AMBA module ingest
- add binary upload streaming and storage quota enforcement
- expand provider packs beyond WG
- allow multiple adventures and multiple custom pages after v1 quotas change







