# ØDIN — The Zero

ØDIN is the standalone birthgate for the Whole Body system. The experience
begins at the root: enter the void, offer birth coordinates, receive a
Dodecanic reading, then optionally bind that reading to a wallet.

## Application routes

- `/` — The Zero and birthgate
- `/reading` — focused birth-coordinate form
- `/reading/result` — calculated House, Element, Archetype, and Pillar
- `/account` — wallet-bound identity and membership
- `/quincunx` — living observer field
- `/guild` — guild membership
- `/login` — root administrator sign-in
- `/admin` — authenticated administrator console

Supporting APIs live under `/api/reading/*`, `/api/guild/*`, and
`/api/telemetry`. Account data and nonce issuance are handled through
`/api/reading/bind`, keeping the public API surface compact. The Swiss
Ephemeris service lives in
`services/ephemeris` and is routed through the Vercel service configuration.

## Local development

```bash
npm install
npm run dev
```

Use `.env.example` as the environment contract. Never commit `.env.local` or
production credentials.

## Required environment

| Capability | Variables |
| --- | --- |
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Wallet identity | `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `WALLET_SESSION_SECRET` |
| Guild payments | `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_GUILD_WEBHOOK_SECRET` |
| Swiss Ephemeris | `SWISSEPH_API_URL`, `SWISSEPH_API_KEY` |

## Verification

```bash
npx tsc --noEmit
npm run lint
npm run build
```

The public Whole Body site is a separate application at
[wholebody.earth](https://wholebody.earth).
