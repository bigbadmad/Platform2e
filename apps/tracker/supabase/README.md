# Database changes and deployment

Two Supabase projects, so a migration is proven before real users depend on it.

| | Production | Staging |
|---|---|---|
| Used by | the live site and the published extension | deploy previews, local testing, smoke tests |
| Keys | `apps/tracker/.env.local` and the production Netlify variables | `apps/tracker/.env.staging.local` and the Netlify deploy-preview variables |
| Data | real sessions | disposable; reset it whenever you like |

Both env files are gitignored. Use the project URL and the publishable (anon) key only. Never put a secret or `service_role` key in either file or in Netlify.

## One-time staging setup

1. In the staging project's **SQL editor**, run `migrations/0001` to the latest, in order, one file at a time. Applying every file to an empty project also proves the whole history still rebuilds from nothing.
2. **Authentication > Sign In / Providers**: turn on **Allow anonymous sign-ins**. The player flow and the smoke tests need it.
3. Check **Database > Replication** lists `session_views` and `declarations` under `supabase_realtime`. Migrations 0001 and 0005 add them.
4. Optionally run `maintenance/schedule_cleanup.sql` so staging tidies itself.
5. Create `apps/tracker/.env.staging.local`:
   ```
   VITE_SUPABASE_URL=https://<staging-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<staging publishable key>
   ```
6. In Netlify, **Site configuration > Environment variables**: keep the production values for **Production**, and add the staging values scoped to **Deploy Previews** (and Branch deploys if you use them). Vite bakes them in at build time, so each deploy picks up the right project.

## Making a change

1. **Write the migration** as the next number. Never edit one that has been applied anywhere.
2. **Apply it to staging** in the SQL editor.
3. **Run the smoke tests against staging** (from the repo root):
   ```
   node apps/tracker/supabase/smoke/declarations.cjs
   node apps/tracker/supabase/smoke/segment-done.cjs
   ```
   They default to `.env.staging.local` and print the project host they are using. Each leaves one closed test session behind and uses two anonymous sign-ins, which Supabase rate-limits per IP, so do not loop them. Pointing a run at another project needs `--env <file>` on purpose.
4. **Test the new client on staging**: open the deploy preview, or run the tracker locally with `npm run dev -w apps/tracker -- --mode staging`. Play a DM and a player through it.
5. **Check the extension** against staging, since it can lag behind the site: `npm run build -w apps/extension -- --mode staging`, then load `apps/extension/dist` unpacked. Run the player flow, and also check the *previously published* extension build against the new migration (see the rule below).
6. **Back up production**, then apply the migration there (below).
7. **Merge** so Netlify deploys the client. For an additive migration, apply it before the deploy.

Note which migration, browser and extension versions passed (the PLAN.md verification rule).

## Compatibility rule: expand, then contract

The deployed client and the extension must keep working after every production migration.

- **Additive** changes (new table, new column with a default, a new function, a new optional parameter) go first and break nobody.
- **Changing a function's signature** must not drop the old one in the same step. Add the new function or overload next to the old one, ship the client that calls it, and remove the old one in a later migration once the site and the extension have had time to update. `drop function` first, as the old checklist said, breaks every client still calling the old signature.
- Never rename or drop a column or function that a released client reads.
- The extension update is the slow part. Do not contract until a release containing the new calls is out and live.

## Backing up production

The data is short-lived (sessions are cleaned up after about 14 days) and the schema is rebuilt from `migrations/`, so a backup before a risky change is enough for now. Check your plan: free projects have no automatic backups. Take one before any migration that touches existing rows or drops anything:

- **Dashboard:** Database > Backups, if your plan offers it.
- **Manual:** `pg_dump` against the project's connection string (Project Settings > Database), kept outside the repo.

Revisit this when accounts and cloud saves arrive (Phase 3 in PLAN.md): saved characters and campaigns are real data and need scheduled backups or point-in-time recovery.

## Not yet in place

- **Supabase CLI.** `supabase db push` would record which migrations each project has applied, instead of relying on the SQL editor and memory. It needs a one-off baseline of the production history, and I have not checked that the existing `0001_name.sql` file names work with it. Adopt it once staging is running.
- **Migrations in CI** against a throwaway database.
