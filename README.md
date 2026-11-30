# NeoAI CRM

The real, working version of the NeoAI CRM design: Sales Inbox, Leads, Pipeline,
Dashboard, Team (per-agent logins), and AI Insights — all reading and writing
the same Supabase project the WhatsApp bot already uses.
git add .
git commit -m ""
git push
## 1. Install dependencies

```bash
npm install
```

## 2. Configure environment variables

Copy `.env.local.example` to `.env.local` and fill in the values:

```bash
cp .env.local.example .env.local
```

- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase project API settings.
- `SUPABASE_SERVICE_ROLE_KEY` — same page, **keep this secret**, server-only.
- `SETUP_SECRET` — any random string, used once (see step 3).
- `ANTHROPIC_API_KEY` — powers the AI Insights analysis.
- `WHATSAPP_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` — WhatsApp Cloud API, for sending replies from the Sales Inbox. Optional for local dev — messages still save to the database without them.

## 3. Create the first (owner) account

Run the app locally (`npm run dev`), then from another terminal:

```bash
curl -X POST http://localhost:3000/api/setup/bootstrap-owner \
  -H "Content-Type: application/json" \
  -d '{"secret":"<your SETUP_SECRET>","name":"Ahmed","email":"you@example.com","password":"a-strong-password"}'
```

This creates your login and marks you as the account **owner**, who can invite
the rest of the sales team from the Team screen inside the app. After this
succeeds once, the route refuses to run again, so it's safe to leave deployed.

## 4. Run locally

```bash
npm run dev
```

Visit http://localhost:3000, log in, and you're in.

## 5. Push to GitHub

```bash
git add -A
git commit -m "NeoAI CRM"
git branch -M main
git remote add origin <your GitHub repo URL>
git push -u origin main
```

## 6. Deploy on Vercel

1. Import the GitHub repo in Vercel.
2. Add the same environment variables from `.env.local` to the Vercel project (Settings → Environment Variables).
3. Deploy. Then run the bootstrap-owner request once against your live URL instead of localhost.

## How it's wired

- **Supabase** (`wa_bot` schema) is the same database the WhatsApp bot writes to — leads and messages appear here automatically as customers message in.
- All reads/writes from this app go through `public.crm_*` Postgres functions (see Supabase migrations), the same convention the bot's own code already uses, so Row Level Security and the exposed-schema setting never get in the way.
- **AI Insights** → "Analyze new conversations" calls Claude once per conversation that's grown since its last pass, classifies win/loss reasons, and stores them in `wa_bot.conversation_analysis`. "Generate improvement suggestions" then asks Claude to turn the aggregate pattern into concrete fixes for the bot's replies.
- Every agent has their own Supabase Auth login (`wa_bot.agents`), replacing the old shared inbox key. Only the account **owner** role can invite teammates.
