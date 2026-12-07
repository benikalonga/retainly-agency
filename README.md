# Retainly

**Offline-first retainer management for agencies and consultancies.** Each client buys a monthly
**hour bank**. Consultants open SLA-tracked tickets and log work against them from anywhere, even
offline; time is rounded to the contract's billing increment. At month end, finance **closes the month**:
unused hours roll over up to a cap, the rest expire, and hours beyond the bank become an **overage**
amount ready to invoice.

![stack](https://img.shields.io/badge/stack-TypeScript%20·%20React%20·%20Node.js%20·%20MariaDB-4f46e5)
![offline](https://img.shields.io/badge/offline--first-PWA-fb7185)
![license](https://img.shields.io/badge/license-MIT-blue)

## Features

### Ticket board
* Open tickets with a reference, priority (`P1`, `P2`, `P3`) and summary. The **SLA due time** is set
  from the priority (4 h, 24 h, 72 h); the first work log counts as the first response.
* Columns *open → in progress → resolved*, sorted by due time; breached tickets are flagged.
* A ticket can only be resolved once work has been logged against it.

### Work logs
* Log minutes, day and a note. Minutes are **rounded up** to the retainer's billing increment
  (6, 10, 15 or 30 minutes); the app shows the billed figure before you submit.
* Work cannot be logged on a closed month or before the ticket was opened.

### Hour bank
* Monthly bank, rolled-over minutes and use this month, with a burn meter (warning at 80 %).
* The account lead sets up the retainer: hours, rollover cap %, overage rate and increment.

### Month close
* `FINANCE` closes past months in order. Rolled-over minutes are consumed first, then the bank.
  The statement records available, used, rolled-over, expired and overage minutes and the overage
  amount (prorated per minute). Statements are immutable.

### Reports (online)
* `GET /api/reports/utilisation?month=YYYY-MM`: billed vs. worked minutes per staff code and client.
* `GET /api/reports/sla`: SLA attainment per client and priority over the last 90 days.

## Roles and scope

| Role | Can |
| --- | --- |
| `CONSULTANT` | open tickets, log work, resolve tickets for the clients in scope |
| `ACCOUNT_LEAD` | set up retainers, view utilisation |
| `FINANCE` | close months, view utilisation |

The device **sync scope** is a list of client codes (`CL_001,CL_002`).

## Domain commands

| Command | Rules enforced server-side |
| --- | --- |
| `retainer.create` | `ACCOUNT_LEAD`, client in scope, one retainer per client, increment 6/10/15/30 |
| `ticket.open` | client in scope with a retainer, unique reference per client, SLA due time from priority |
| `work.log` | ticket not resolved, month not closed, not before the ticket opened, rounding to the increment |
| `ticket.resolve` | not already resolved, some work logged |
| `month.close` | `FINANCE`, past month, in order, rollover cap, per-minute overage |

## Data model (MariaDB)

| Table | Purpose |
| --- | --- |
| `retainers` | hour bank, rollover cap, overage rate, increment, rollover balance, last closed month |
| `tickets` | reference, priority, SLA due time, first response, status, billed minutes |
| `work_logs` | raw and billed minutes per staff code, day and ticket |
| `month_statements` | immutable month close per client |
| `sync_mutations`, `sync_change_log` | exactly-once command log and the change feed devices pull |

## Architecture

```
apps/
  web/      React 18 + Vite PWA (TypeScript). Dexie (IndexedDB) holds every synced row and the outbox.
  server/   Node.js 20 + Express API (TypeScript). MariaDB through the official `mariadb` driver.
packages/
  shared/   Domain rules, validation schemas (zod) and money helpers used by both sides, with unit tests.
```

### Offline-first sync

1. **Every write is a command.** The app never edits server rows directly. It writes an optimistic
   local row (flagged *pending sync*) and appends a command with a client-generated `mutationId` to an
   IndexedDB **outbox**, in the same local transaction.
2. **Push.** When the device is online the outbox is sent in order to `POST /api/sync/push`. Each
   command runs in its own MariaDB transaction and is recorded in `sync_mutations`, so a replayed
   command returns its first result: commands are applied **exactly once**.
3. **Validate on the server.** Business rules are enforced against authoritative data. A broken rule
   rejects the command; the device shows it under *Sync issues* where it can be retried or discarded
   (discarding also removes the optimistic row).
4. **Pull.** Applied commands append row snapshots to `sync_change_log`. Devices pull them incrementally
   by sequence number (`GET /api/sync/pull?since=`), filtered by the device's **sync scope**.
5. **Background loop.** Sync runs on start, when the network returns, when the app becomes visible and
   every 15 seconds, with exponential back-off on failure. The service worker caches the app shell only;
   API data never goes through the HTTP cache.

Reports marked *online* in the app are computed by the server and need a connection; every other
screen reads IndexedDB and works offline.

## Getting started

Requirements: **Node.js 20.11+** and **MariaDB 10.6+** running locally or on your network. No Docker needed.

```bash
npm install
cp apps/server/.env.example apps/server/.env   # then replace every CAPITALISED placeholder
npm run db:migrate                              # creates the database and applies migrations/
npm run db:seed                                 # optional demo reference data (codes only)
npm run dev                                     # API on :4000, PWA on :5173 (proxied /api)
```

Open `http://localhost:5173`, then use **Settings** to choose the operator code, roles and sync scope
of this device. Install the app from the browser menu to use it as a standalone PWA.

| Script | What it does |
| --- | --- |
| `npm run dev` | API (tsx watch) and web (Vite) together |
| `npm run build` | Production build of the API (`apps/server/dist`) and the PWA (`apps/web/dist`) |
| `npm run typecheck` | Strict TypeScript check of every workspace |
| `npm test` | Unit tests of the shared domain rules (Vitest) |
| `npm run db:migrate` / `db:seed` | Apply SQL migrations / load demo reference data |

## Configuration

All configuration lives in `apps/server/.env` (see `.env.example`). Every value in the example is a
`CAPITALISED_PLACEHOLDER`; nothing real is committed.

| Variable | Meaning |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MariaDB connection |
| `CORS_ORIGIN` | Comma separated list of allowed browser origins |
| `ORG_NAME`, `ORG_CONTACT` | Placeholders printed on documents |

## Security and privacy

* **No personal data.** People, sites and counterparties are identified by opaque codes
  (`USER_001`, `SITE_001`…). Names, addresses, phone numbers and e-mails are deliberately not modelled;
  labels in the seed are `CAPITALISED_PLACEHOLDERS`.
* **No passwords or API keys.** The API expects an identity-aware proxy (OIDC, mTLS…) in front of it
  that injects verified `X-Actor-Id`, `X-Actor-Roles` and `X-Sync-Scope` headers. The headers set by the
  Settings screen are for local development only. Never expose the API directly.
* Every command is validated with zod and by server-side rules, runs in a transaction, and is
  audit-logged with actor, device and result in `sync_mutations`.

## License

[MIT](LICENSE): free to use, modify and distribute.
