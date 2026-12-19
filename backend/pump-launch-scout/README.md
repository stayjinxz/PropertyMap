# PUMP LAUNCH SCOUT

A cloud-hosted Pump.fun new-token event monitor.

## Current milestone

- Connects to PumpPortal's public data WebSocket.
- Subscribes to `subscribeNewToken`.
- Logs newly observed token events and deduplicates mint addresses.
- Reconnects after a dropped connection.
- Exposes `/health` for hosting-platform health checks.

**Safety:** this milestone is monitoring-only. It does not hold a wallet, request a seed phrase/private key, sign transactions, or buy/sell tokens. No trades can happen from this service.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm start
```

Then visit `/health` on the service's HTTP port.

## Render deployment

Create a separate Web Service using this repository:

- Branch: `main`
- Root Directory: `backend/pump-launch-scout`
- Runtime: Node
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/health`

Use an always-on instance for continuous monitoring. A sleeping/free instance may not provide uninterrupted 24/7 monitoring.

## Next milestones

1. Token metadata and risk-screening pipeline.
2. Private alert feed and explicit buy/sell proposal cards.
3. Manual approval workflow.
4. Solflare-compatible transaction signing, with the user signing every transaction in their wallet.

Never add a wallet seed phrase or private key to this service.
