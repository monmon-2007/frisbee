# 🥏 The Golden Disc Awards

Live voting for the frisbee group's Christmas party: best main dish, best dessert and ugliest sweater.

| Page | Who | What |
|---|---|---|
| `/` | everyone, on their phone | check in with first + last name, pick up to 3 per category |
| `/live` | the projector / TV | live scoreboard, QR code to vote, foul counter, play-by-play |
| `/admin` | the Commissioner | run the reveal ceremony, open/close categories, add wildcard awards, add entries (snap a photo), pardon fouls, throw out ballots, add late voters, export CSV |

## Party features

- **Reveal ceremony.** On `/admin`, pick a category and press Start: the TV goes full screen, voting for it closes, and each **Next** plays a drumroll and reveals 3rd → 2nd → 1st (ties share a step), with confetti for the winner. Finish with **Superlatives**. Click "Sound off" on the TV once to enable drumrolls and whistles.
- **Superlatives**, computed automatically: ⚡ Fastest Hands, 🐢 Most Stalled, 🚩 Least Spirited Player, 👑 Kingmaker, 🔮 The Oracle, 🕶️ Secret Agent.
- **Hype reactions.** Phones get 🔥 🥏 🎅 😂 👏 🎄 buttons; they float up the TV with the sender's first name.
- **Predict the winner.** Phones can guess each category's winner until its voting closes; correct guesses earn The Oracle.
- **Player jersey.** Every voter gets a jersey card with a number, nickname and position.
- **Lead changes** pop a banner on the TV ("🔥 HUCK! Salmon takes the lead…").
- **Named fouls.** The TV says who tried to vote as whom (switch off on `/admin` if you'd rather not name names).
- **Wildcard awards** can be added from `/admin` mid-party; entries don't need a photo.
- **🔄 Switch player** on phones logs out so people can try another name (and get caught).

## One phone, one ballot

The first name used on a phone "owns" that phone. If someone then tries a different name on it, they get a full-screen
referee call (🚩 *TRAVEL!*, *PICK!*, *SPIRIT FOUL!*…) and the attempt is logged on `/admin` and counted on the scoreboard.

The phone is recognised by a random id kept in both `localStorage` and an HttpOnly cookie, so clearing one isn't enough.
A browser fingerprint is recorded too, but identical phones can share one, so it only shows as a *hint* on `/admin` and never blocks anyone.

**Incognito.** A private tab starts with no id, so it would slip past the check above. The page detects private
browsing (a best-effort browser heuristic) and sends it along with two fingerprints. If a private tab looks like a phone
that logged in under a *different* name in the last 30 minutes, it gets an "INCOGNITO! 🕶️" challenge: own up, or
"plead innocent" and carry on. Pleas are flagged on `/admin`, where you can throw out that ballot. Identical phones can
look the same, which is why a private tab is never blocked outright. A private tab with no lookalike just gets a teasing toast.

Sharing a phone for real? The blocked person taps "We're honestly sharing a phone", shows the Commissioner the code, and the Commissioner presses **Pardon**.

## How votes are counted

Votes live in Redis, not in a gist. Each ballot is written with `HSETNX` (one per person per category, enforced on the server)
and each pick increments a counter with `HINCRBY`. Both are atomic, so any number of people can vote at the same moment
without overwriting each other.

## Deploy to Vercel

1. Push this repo to GitHub and **Import** it at vercel.com/new (framework preset: *Other*, no build command).
2. In the project → **Storage** → **Create Database** → **Upstash for Redis** (free tier is plenty) → connect it to the project.
   This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.
3. In **Settings → Environment Variables** add:
   - `ADMIN_PASSWORD`: the Commissioner's password for `/admin`
   - `SESSION_SECRET`: any long random string
   - `PARTY_TZ` (optional): time zone for the superlative times, e.g. `America/Toronto` (default `America/New_York`)
4. Redeploy. Open `/admin`, check the entries, then put `/live` on the TV.

## Run locally

```bash
npm install
npm run dev
```

Opens on http://localhost:3000 with in-memory storage and admin password `admin`.

## Editing

- Voter roster: `lib/voters.js` (or add late arrivals on `/admin`)
- Category names, picks per category, foul messages: `lib/config.js`
- Starting entries: `lib/defaultItems.js` (last year's; edit/delete them on `/admin`)
