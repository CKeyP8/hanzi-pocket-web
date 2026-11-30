# Hanzi Pocket AI Worker (Cloudflare Workers AI · Qwen)

This tiny Cloudflare Worker powers online translation for **Daily Sentences** and **3 + 2 star sentence checking** for **Word Soup**, using Cloudflare's built-in **Workers AI (Qwen)** on the free tier—no third-party API key required.

## Deploy in 3 Steps

1. **Install Wrangler (once) and log in to Cloudflare:**
   ```sh
   npx wrangler login
   ```
2. **Deploy from the `worker` folder:**
   ```sh
   cd worker
   npx wrangler deploy
   ```
   Cloudflare will print your live Worker URL, such as:
   `https://hanzi-pocket-ai.<your-subdomain>.workers.dev`
3. **Connect Hanzi Pocket:**
   - Either set `DEFAULT_AI_URL` in `public/pocket-app.js` (or `VITE_AI_WORKER_URL` in your GitHub Actions / `.env` build config) so every user gets it automatically,
   - Or paste the Worker URL inside **Settings → AI Sentence Service** in the app.

## Security Included
- **Origin lock (`ALLOWED_ORIGINS`):** Only accepts browser requests from `https://ckeyp8.github.io` (and localhost for dev).
- **Length lock:** Rejects payloads over 4 KB or sentences over 240 characters.
- **Fair daily cap (`DAILY_LIMIT_PER_IP`):** Defaults to 60 checks/day per IP so a single device cannot exhaust the free tier for the group.
- **Optional secret token:** If you want an extra lock, run `npx wrangler secret put APP_TOKEN` and enter the same token in the app.
