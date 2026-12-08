# GulfDial
Cloud contact-center MVP for the UAE (Cloudflare Workers + D1, React).
Deploy: `npm install && npm run build && npx wrangler deploy`
Then open `https://<your-worker>/api/setup` with POST once to seed demo data (POST /api/setup).
Demo logins: owner@gulfdial.test, admin@demo.test, manager@demo.test, agent@demo.test (password Demo@12345)
D1 database `gulfdial` (id in wrangler.jsonc) already has the schema applied.
Optional: enable R2, add bucket `gulfdial-files` + r2_buckets binding FILES for recordings/KYC; set LiveKit secrets for the team voice room.
