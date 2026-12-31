# Constellation: rules for coding agents

Start with `README.md` for what the app does and how it uses Supabase. `git log` shows what changed
last.

## Rules

1. **This repo is public.** Never commit `.env*` files (except `.env.example`), keys or tokens. The
   Supabase publishable (anon) key is meant for the browser. The service role key bypasses every
   security rule and must never be used here.
2. **Never rewrite history.** The commits from 10 December 2026 are the record of a 90-minute build:
   no amend, squash, rebase or force-push.
3. **Ask the owner before pushing or deploying.**
4. **The live database holds real people.** Don't delete or change their rows. `npm run dev` uses the
   database in `.env.local`, so anyone you add while testing is public until you remove them.
5. **Schema changes go in `supabase/schema.sql` too,** so a new project can be set up from it.
6. **Say what you checked.** Don't claim something works without running it.

## Things to know before changing code

- Both pages are client components that call Supabase directly. Security lives in the database, so a
  new table needs row-level security, and anything that depends on who you are needs a Postgres
  function that checks the device key, like `delete_person` does.
- The device key and the person's id are in localStorage as `constellation-key` and
  `constellation-me`. Renaming either one locks existing people out of their own star.
- Each page opens one Realtime channel, `room`. Add new events to it rather than opening another
  channel, and keep emoji and waves rate-limited. The free plan limits connections and messages.
- The titles and color palette exist twice, in `app/page.tsx` and `lib/fun.ts`. Change both, or a
  person gets a different title on each page.
- The live address is fixed in `public/qr.svg` and in the QR text in `app/page.tsx`. Change both if
  the domain changes.

## Checks

| Command | What it does |
|---|---|
| `npm run build` | Must pass before a deploy |
| `npm run qa` | 32 live checks of security and Realtime. Adds two "QA Bot" people to the database in `.env.local`, then removes them. |
| `npm run lint` | Currently fails on code from the event: `setState` in effects, and `require()` in `scripts/qa.cjs`. Don't add new errors. |

Deploy with `npm run build`, then `npx vercel --prod --yes`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
