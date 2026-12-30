# Sahaaya server

Stage 1: the PostgreSQL tables and access rules. The app does not use this yet.

| File | What it does |
| :--- | :--- |
| `tables.sql` | The tables |
| `access.sql` | Who may see and change what, and the activity log |
| `create.cjs`, `setup.cjs` | Makes the database. Run once |
| `sample.cjs` | The app's scheme list and invented families |
| `test/access.test.cjs` | Tries to read and change records that each role should not reach |

```bash
npm install
npm test        # uses a temporary PostgreSQL, never the real one
npm run setup   # asks for the PostgreSQL password, then makes the "sahaaya" database
```

If PostgreSQL is not in `D:/PostgreSql/bin`, set `PG_BIN` to its `bin` folder before `npm test`.

Setup writes the server's own login to `.env.local`, which git ignores. Never share or commit it.

## Who sees what

| Role | Reads | Changes |
| :--- | :--- | :--- |
| Field officer | Families in their ward | Those families, their care and applications |
| Citizen | Their own family | Nothing, but can raise a complaint |
| Health Inspector | Name, phone and care needs in their panchayat | Care only |
| Panchayat admin | Ward totals, complaints, staff accounts, activity log | Schemes, complaints, staff accounts |

These rules protect against mistakes in the server's code. They do not help if someone takes over the server itself, so it still needs its own protection.

## Not here yet

Sign-in (stage 2), syncing with the app (stage 3), and encryption, backups and a record of who viewed what (stage 4). Use invented families only until those are done.
