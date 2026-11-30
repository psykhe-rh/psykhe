# Psykhe

Anonymized AI, paid per call. One wallet, one balance and one key for chat, image, video and music.
Your wallet, IP address and device are stripped before a request leaves the gateway; the model host sees
one pooled key and your prompt.

- Site: https://psykherh.xyz
- CLI: `npx psykhe` ([cli/](cli/))
- Token: $PSYK on Robinhood Chain

## Run it

```
npm install
cp .env.example .env.local        # MOCK_UPSTREAM=1 + empty RPC_URL runs fully offline
npm run dev                       # http://localhost:3660
npm test                          # unit tests
node scripts/smoke.mjs            # end-to-end (needs MOCK_UPSTREAM=1, empty RPC_URL, REDEEM_CODES=WELCOME5:5)
```

## API

OpenAI-compatible. Send `Authorization: Bearer psykhe_…`, or use the free prompts without a key.

| Route | What |
|---|---|
| `GET /v1/models` | catalog with prices |
| `POST /v1/chat/completions` | stream or not. Receipt in `X-Psykhe-Charged/Held/List` headers, or a `: receipt {...}` SSE comment |
| `POST /v1/jobs` → `GET /v1/jobs/{id}` → `GET /v1/jobs/{id}/content` | image, video and music; the file is deleted after the first download |
| `POST /v1/outgoing` | shows the exact request that would leave for the host; nothing is sent or charged |
| `/api/auth/nonce`, `/api/auth/verify`, `/api/auth/logout` | Sign-In with Ethereum, 24 h httpOnly session |
| `/api/me`, `/api/usage`, `/api/activity` | balance, deposit address, 30-day spend, billing rows |
| `/api/keys`, `/api/keys/{id}` | create (shown once), rename, spend cap, model allow-list, revoke |
| `/api/deposits` | USDG deposits to your own address |
| `/api/trial`, `/api/status`, `/api/contract` | free prompts left, health and retention, token contract |

```
curl https://psykherh.xyz/v1/chat/completions \
  -H "Authorization: Bearer $PSYKHE_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"nemotron-3.5-lightning","messages":[{"role":"user","content":"Hello"}]}'
```

## How it works

- **Billing**: integer micro-USD in SQLite (`node:sqlite`). Each call holds its worst case, then settles to
  what it really used and returns the rest. A call that fails before any output costs nothing.
- **Providers**: chat from NVIDIA (Kimi falls back to Moonshot while NVIDIA is not answering, picked by a
  10-minute probe), Gemini from Google, image, video and music from kie.ai, all under one pooled key per host.
- **Privacy**: an allow-listed body leaves the gateway, with no IP, user agent or wallet. Host fields and
  provider model ids are stripped from replies. Only a billing row is kept, deleted after 30 days. Prompts
  and replies are not stored.
- **Your own AI**: the chat and the CLI (`psykhe use ollama`) also talk to a model you run yourself (Ollama,
  LM Studio) or to your own key on any OpenAI-compatible API (OpenAI, OpenRouter, Groq, …). Those calls go from
  the browser or terminal straight to that address, never through the gateway, and are not billed.
- **Keys**: `psykhe_…`, stored as SHA-256 only, with optional spend cap, expiry and model allow-list.
- **Free prompts**: 30 chat prompts (10 images) per browser on the models marked free.
- **Deposits**: one deposit address per account on Robinhood Chain, derived from a seed the server keeps.
  The server never signs. USDG is credited at face value after 20 confirmations.
- **Holder Credit**: an hourly pool split across $PSYK holders as platform credit, when the pool is set.

Every brand string (name, ticker, cookie, header and key prefix) lives in `lib/brand.ts`.
