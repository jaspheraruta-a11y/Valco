<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/1b904fc8-c859-4c6f-bc24-588ac3924501

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Deploying to Vercel

The storefront is built by Vite into `dist/`, while the Express API in
`src/server/api.ts` runs as a Vercel Function through `api/index.ts`.
`vercel.json` rewrites `/api/*` to that function (keeping the original path)
and serves `index.html` for client-side routes.

1. Import the repo into Vercel. Build settings are already defined in
   `vercel.json` (framework `vite`, build `npm run build`, output `dist`).
2. Add these Environment Variables in **Project Settings → Environment Variables**
   (apply to Production and Preview), then redeploy:
   - `VITE_SUPABASE_URL` — build-time, exposed to the browser
   - `VITE_SUPABASE_ANON_KEY` — build-time, exposed to the browser
   - `SUPABASE_URL` — server-only (falls back to `VITE_SUPABASE_URL`)
   - `SUPABASE_SERVICE_ROLE_KEY` — server-only secret, **never** prefix with `VITE_`
   - Optional: `TRACKING_TOKEN_SECRET`, `PAYMONGO_SECRET_KEY`,
     `PAYMONGO_WEBHOOK_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`,
     `ADMIN_NOTIFICATION_EMAIL`
3. Run the SQL files in `supabase/migrations/` (in order) in the Supabase SQL Editor.
4. Verify the deployment:
   `GET https://<your-deployment>/api/health/supabase` should return
   `{"configured":true,...}`. Then check the menu loads.

Notes:
- Serverless functions cannot keep long-lived SSE connections forever; the app's
  live tracking falls back to polling when the stream closes.
- Vercel caps request bodies at ~4.5 MB on Hobby, so very large payment proof or
  menu image uploads may need a smaller file.

