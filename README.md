# Constellation

**1st place at Supabase Builder Day Peshawar, 10 December 2026.** Built solo in 90 minutes.

Constellation is a live map of everyone in a room. You add your name and up to three tags, like
`ai`, `flutter` or `fintech`, and appear as a star linked to everyone who shares a tag. Every
screen updates the moment someone joins.

## What it does

- **Join in seconds.** Name, up to three tags, and optionally where to find you. No sign-up.
- **Live map.** A force-directed graph of everyone, linked by shared tags. New people fly in on
  every screen.
- **Tap a star** to see their funny title, where to find them, and an icebreaker based on what
  you share.
- **Wave and react.** A wave makes someone's star pulse on every screen and tells them who waved.
  Emoji reactions float up on every screen in the room.
- **Swipe for teammates** at `/match`. Swipe right on people you'd build with; if they swipe right
  too, it's a match.
- **Remove me** takes you off the map at any time.
- **Scan to join.** A QR code, with a full-screen view for the projector.

## How it uses Supabase

**Database.** One `people` table. Row-level security lets the public read the map and add people,
nothing else. Anything that needs to know who you are goes through Postgres functions that check a
secret key kept only on your device, so there's no login:

| Function | What it does |
|---|---|
| `add_person` | Saves you and your device's key |
| `delete_person` | Removes you, only with your key |
| `like_person` | Records a right-swipe and says whether it's mutual |
| `my_matches` | Lists your matches, only with your key |

The `person_keys` and `likes` tables are closed to the public entirely.

**Realtime.** Each browser opens one channel and uses it two ways:

- **Postgres Changes** pushes every insert and delete on `people`, so stars appear and disappear
  live.
- **Broadcast** carries emoji, waves and match alerts between browsers without writing to the
  database.

It stays inside the free tier: one connection per visitor, no Presence, and emoji and waves are
rate-limited.

## Stack

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · react-force-graph-2d · Supabase · Vercel

## Run it yourself

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) in its SQL editor.
2. Copy `.env.example` to `.env.local` and fill in your project URL and publishable (anon) key.
3. Run `npm install`, then `npm run dev`, and open http://localhost:3000.

`npm run qa` checks the security rules and Realtime against your project: it adds two test
people, runs 32 checks and removes them again.

## Files

| Path | What it is |
|---|---|
| `app/page.tsx` | The map: joining, the graph, cards, waves, emoji, QR code |
| `app/match/page.tsx` | Swipe for teammates |
| `lib/supabase.ts` | The Supabase client |
| `lib/fun.ts` | Funny titles, avatars, the compatibility score |
| `supabase/schema.sql` | Tables, security rules, functions and Realtime setup |
| `scripts/qa.cjs` | Live checks of the security rules and Realtime |

## The build

The commit history is the build as it happened on 10 December 2026. Commits after the event add
only this README, the schema file and the test script, and remove unused starter icons.
