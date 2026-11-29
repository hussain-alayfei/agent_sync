# 4. Adapting it to your platform

The demo is one way to wire the idea. In a real newsroom platform, keep the contract and move the pieces to where they belong.

## The contract to keep

1. A story reaches "final text" (after the editor and checker agents).
2. The platform asks for approval by phone: it sends **callee + headline + short summary** to the ElevenLabs agent.
3. The agent asks one yes/no question and returns **decision** (approve / reject / hold) + **note**.
4. Only `approve` moves the story on air, exactly once. Silence, no answer or anything unclear is `hold`.

## Where each piece goes

| Demo piece | In your platform |
|---|---|
| `CALLEES` env var | Your users table: each editor's name and verified phone, plus a flag "can approve by phone". Read it on the server only |
| `POST /api/call` | A backend action on your story, e.g. "Request phone approval", allowed only for roles that may publish |
| `newsroom_calls` table | A column set or table in your own database, linked to the story id |
| Page polling (`GET /api/call?id=`) | Replace with ElevenLabs' **post-call webhook** (below), so approval works with no page open |
| `newsroom_call_publish` → anchor | Your publish step. With the Zaid backend in this repo, see below |

## Use the post-call webhook instead of polling

ElevenLabs can POST each finished conversation to your server (Agents → Settings → Post-call webhook, or per agent in its settings). The body carries the `conversation_id`, the transcript and `analysis.data_collection_results`. Verify its HMAC signature with the webhook secret, then:

1. Find your call record by `conversation_id`.
2. Store decision and note.
3. If `approve`, publish the story inside a transaction that checks it was not already published.
4. Answer `200` quickly.

Keep polling as a fallback for the editor watching the page, but let the webhook do the publishing. A workspace-level webhook affects every agent in the workspace, so set it per agent, or filter by `agent_id` in your handler.

## With the Zaid backend in this repo

The Zaid backend reads only **approved** segments (see `../API.md`). Phone approval maps onto it directly:

1. Create the segment as a draft: `POST /api/v1/segments` with `approved: false` (or omitted) and your `externalId`.
2. Start the approval call with `headline` and `summary` from the segment.
3. On `approve`: `POST /api/v1/segments/{id}/approve`. Zaid reads it at the next boundary; for breaking news use `POST /api/v1/breaking`.
4. On `reject`: `POST /api/v1/segments/{id}/withdraw`. On `hold`: leave it as a draft.

The signed event webhook of the Zaid backend (`../docs/08-realtime-relay.md`) can then tell your newsroom when the story is actually on air.

## Who gets called

- Keep a short, explicit list of people who can approve by phone, and only call numbers from that list.
- Log who approved, when, and the conversation id (the transcript and audio stay in ElevenLabs for review).
- Add an "approve by phone" fallback order (editor, then deputy) if you want; call one person at a time and stop at the first clear answer.

## Other uses of the same agent pattern

The same "call → one question → structured answer → action" shape works for: confirming a breaking story with a correspondent, asking a reporter for a missing fact (a `note`-only call), or telling a presenter that a segment moved. Each is a new agent (or the same agent with different dynamic variables) and the same two API calls.
