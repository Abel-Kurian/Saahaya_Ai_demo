# Sahaaya server

The PostgreSQL database (stage 1) the program that phones talk to (stage 2), and tests that run the app's own syncing against it (stage 3).

| File | What it does |
| :--- | :--- |
| `tables.sql` | The tables |
| `access.sql` | Who may see and change what, and the activity log |
| `signin.sql` | Passwords, sign-in sessions and lockouts, kept inside PostgreSQL |
| `server.cjs` | The server: checks each request and passes on who is asking |
| `records.cjs` | Turns the app's records into table rows and back |
| `passwords.cjs` | Password hashing and temporary passwords |
| `create.cjs`, `setup.cjs` | Makes the database. Run once |
| `sample.cjs` | The app's scheme list and invented families |
| `test/access.test.cjs` | Asks PostgreSQL for records that each role should not reach |
| `test/server.test.cjs` | Uses and attacks the running server over HTTP |
| `test/sync.test.cjs` | Several pretend phones: offline work, lost answers, clashes, refusals |

```bash
npm install
npm test        # uses a temporary PostgreSQL, never the real one
npm run setup   # once: asks for the PostgreSQL password and a new one for the invented sign-ins
npm start       # http://127.0.0.1:4000, reachable from this computer only
```

If PostgreSQL is not in `D:/PostgreSql/bin`, set `PG_BIN` to its `bin` folder before `npm test`.

Setup writes the server's own login to `.env.local`, which git ignores. Never share or commit it.

## Connecting the app

In the project folder, make a file called `.env.local` with the server's address, then restart `npx expo start`. Git ignores this file.

| Trying it in | `.env.local` in the project folder | Start the server with (PowerShell, in `server`) |
| :--- | :--- | :--- |
| A browser on this computer | `EXPO_PUBLIC_SERVER_URL=http://127.0.0.1:4000` | `$env:ALLOW_ORIGIN='http://localhost:8081'; npm start` |
| A phone on the same Wi-Fi | `EXPO_PUBLIC_SERVER_URL=http://<this computer's address>:4000` | `$env:HOST='0.0.0.0'; npm start` |

Both are for invented families only: plain `http` can be read by others on the network. A released app refuses any address that is not `https`. Delete the line to go back to using the app without a server.

## Who sees what

| Role | Reads | Changes |
| :--- | :--- | :--- |
| Field officer | Families in their ward | Those families, their care and applications |
| Citizen | Their own family | Nothing, but can raise a complaint |
| Health Inspector | Name, phone and care needs in their panchayat | Care only |
| Panchayat admin | Ward totals, complaints, staff accounts, activity log | Schemes, complaints, staff accounts |

These rules protect against mistakes in the server's code. They do not help if someone takes over the server itself, so it still needs its own protection.

## Signing in

- Passwords are stored only as PBKDF2-SHA256 hashes (600,000 rounds). The server's own login cannot read them.
- Five free tries, then a wait of 30 seconds that doubles up to 15 minutes. One address gets 30 tries a minute.
- A sign-in lasts 7 days after its last use, and 30 days at most. Switching an account off ends it at once.
- A temporary password can only be used to choose a new one.

## Requests

Everything is JSON. Send `Authorization: Bearer <token>` after signing in. Problems come back as `{ "error": "..." }`.

| Request | What it does |
| :--- | :--- |
| `POST /sign-in`, `/sign-up`, `/sign-out`, `/password` | Signing in and passwords |
| `GET /me`, `GET /records` | Who is signed in, and everything they may see |
| `PUT /households/:id`, `/members/:id`, `/follow-ups/:id`, `/applications/:id` | Saves a whole record. Send the `version` last seen, or none if it is new |
| `PUT /members/:id/documents`, `/doses`, `/visits`, `/readings` | Adds or changes one entry. `DELETE .../:key` removes it, except readings. `DELETE /follow-ups/:id` too |
| `POST /grievances`, `PATCH /grievances/:id` | Raises, assigns or resolves a complaint |
| `POST /rules` | Publishes a new version of a scheme's rule. The old one is kept |
| `GET` and `POST /accounts`, `PATCH /accounts/:id`, `POST /accounts/:id/reset` | Accounts and temporary passwords |
| `GET /audit` | The latest 300 log entries |

If someone else changed a record first, the answer is 409 with their copy, and nothing is overwritten.

## Not here yet

HTTPS (needed before a phone connects for real). Behind a hosting company's proxy, the limit per address also needs the visitor's real address. Then encryption, backups and a record of who viewed what (stage 4). Use invented families only until those are done.
