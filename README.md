# moneyapp

A dark, mobile-first personal spending tracker. Amounts are stored in their original currency and in SEK.

## Run locally

Use Node.js 22.x and an empty PostgreSQL database. From this directory:

```sh
npm ci
cp .env.example .env.local
```

Set `DATABASE_URL` in `.env.local`. For local owner access, set `ACCESS_PIN` to a separate test passphrase of 24–128 characters. Run the migration and start the app:

```sh
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000).

# Deploy moneyapp to Vercel

Run these commands from the moneyapp project directory using Node.js 22.x and npm. The app uses PostgreSQL, with a connection string stored in `DATABASE_URL`. Frankfurter requires no API key.

1. In the [Neon Console](https://console.neon.tech/), create a Postgres project in a region near your Vercel functions. In **Connect**, choose the production branch, database and role. Copy both the pooled and direct connection strings. Keep the SSL options Neon provides.
2. Install from the lockfile and create or link the Vercel project. Select Next.js and Node.js 22.x in the project settings.

   ```sh
   npm ci
   npx vercel@latest login
   npx vercel@latest link
   ```

3. Set the **Production** environment variables. Paste the pooled connection string when prompted for `DATABASE_URL`. Use a password manager to generate and store a unique owner passphrase of 24–128 characters. Add it as a Secret named `ACCESS_PIN` in the Vercel dashboard. The public page shows monthly spending totals. Owner features require a valid session and remain closed if the passphrase is missing.

   ```sh
   npx vercel@latest env add DATABASE_URL production
   npx vercel@latest env add ACCESS_PIN --environment production --type secret
   ```

   Enter the passphrase only at the secure prompt or in the Vercel dashboard. Deploy after setting or rotating it. Rotation invalidates cookies signed with the previous passphrase. Use a separate database and passphrase for Preview.

4. Apply the committed Drizzle migrations to the production database. After entering the first command, paste the **direct** Neon connection string and press Enter. The shell hides the input.

   ```sh
   read -rs MONEYAPP_MIGRATION_URL
   DATABASE_URL="$MONEYAPP_MIGRATION_URL" npm run db:migrate
   unset MONEYAPP_MIGRATION_URL
   ```

5. Deploy and open the URL printed by the CLI.

   ```sh
   npx vercel@latest --prod
   ```

   Apply new migrations before later deployments that depend on them. Keep Vercel Deployment Protection enabled for old deployment URLs. During a rollback, promote only a build that enforces owner access.

## Test checklist

- Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.
- On a local synthetic database, add an SEK entry and a foreign-currency entry dated on a weekend. Check the original amount, SEK amount and effective rate date. Edit, delete, undo and reload.
- Save the four monthly inputs, including a negative Splitwise amount. Check the balance formula, day drill-down and both charts.
- Export a date range as CSV, JSON and clipboard text. Confirm the date boundaries, range totals and monthly figures.
- Preview a copy of the old sheet, confirm the year mapping, inspect any differences, import it twice and undo the batch. The second import should leave the entry count unchanged.
- At 393 × 852, check tab navigation, touch controls and swipe. On iPhone Safari, use **Share → Add to Home Screen** and open the installed app. Use a private tab to verify that the production home shows monthly spending totals and private routes redirect to owner sign-in. Sign in, then sign out and verify that private access closes again.
