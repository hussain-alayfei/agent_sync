# 2. APIs and backend

## ElevenLabs API calls used

All with the header `xi-api-key: <ELEVENLABS_API_KEY>` (server side only).

**Start the call (Twilio line)**

```http
POST https://api.elevenlabs.io/v1/convai/twilio/outbound-call
{
  "agent_id": "<agent id>",
  "agent_phone_number_id": "<phone line id>",
  "to_number": "+9665XXXXXXXX",
  "conversation_initiation_client_data": {
    "dynamic_variables": { "callee_name": "…", "headline": "…", "summary": "…" }
  }
}
→ { "success": true, "conversation_id": "conv_…", "callSid": "CA…" }
```

For a number imported as a **SIP trunk** (the official Saudi number route, file 03) the same call goes to `POST /v1/convai/sip-trunk/outbound-call` with the same fields.

**Read the call**

```http
GET https://api.elevenlabs.io/v1/convai/conversations/{conversation_id}
→ {
    "status": "initiated" | "in-progress" | "processing" | "done" | "failed",
    "transcript": [ { "role": "agent" | "user", "message": "…", "time_in_call_secs": 0 } ],
    "analysis": { "data_collection_results": { "decision": { "value": "approve" }, "note": { "value": "…" } } },
    "metadata": { "call_duration_secs": 75, "termination_reason": "…", "warnings": [] }
  }
```

`processing` lasts a few seconds after hang-up while the decision is extracted. Only read `decision` once the status is `done`.

Other useful calls: `GET /v1/convai/conversations?agent_id=…` (list), `GET /v1/convai/conversations/{id}/audio` (recording).

## The backend endpoint

[code/call.js](code/call.js) is one Vercel serverless function. Any backend can do the same.

**`POST /api/call`** with header `x-publish-key`
Body `{ callee, title, text, model }` → `{ ok, id }`

1. Looks up `callee` in the `CALLEES` env var and rejects unknown names. Numbers never come from the browser.
2. Creates the database row (`newsroom_call_create`), which checks the publish key first, so a wrong key places no call.
3. Starts the ElevenLabs call with the dynamic variables, and stores the `conversation_id` (status `ringing`).
4. If the call cannot start, it marks the row `failed` with the reason.

**`GET /api/call?id=<id>`** with header `x-publish-key` → `{ ok, call, transcript }`

1. Reads the row. If the call is not finished, it reads the ElevenLabs conversation and maps its status: initiated → `ringing`, in-progress → `in_call`, processing → `processing`, done → `done`, failed → `failed`.
2. On `done`: reads `decision` and `note`. If the editor never spoke, the decision is forced to `hold` with error `no answer`.
3. On `done` + `approve`: calls `newsroom_call_publish`, which sends the story to the anchors **once**, however many times this is read.
4. Returns the row without the story text, plus the transcript for the page.

## Database

[code/newsroom_calls.sql](code/newsroom_calls.sql) (Postgres / Supabase). Table `newsroom_calls`:

| Column | Meaning |
|---|---|
| `callee`, `callee_name` | The callee's label and name (never a number) |
| `title`, `text`, `model` | The story and the anchor's voice model |
| `conversation_id` | The ElevenLabs conversation |
| `status` | starting → ringing → in_call → processing → done, or failed |
| `decision`, `note`, `error` | approve / reject / hold, the editor's remark, why it failed |
| `story_id` | The published story, once |

Row-level security is on with no policies, so the table is only reachable through four `SECURITY DEFINER` functions that check the publish key: `newsroom_call_create`, `newsroom_call_set`, `newsroom_call_get`, `newsroom_call_publish`. `newsroom_call_publish` locks the row (`for update`) and calls the existing `publish_story`, so a double read cannot publish twice.

## Server environment variables

| Name | Value |
|---|---|
| `ELEVENLABS_API_KEY` | ElevenLabs key (sensitive) |
| `NEWSROOM_AGENT_ID` | The agent id |
| `NEWSROOM_PHONE_NUMBER_ID` | The phone line id in ElevenLabs |
| `CALLEES` | JSON, sensitive: `{"editor": {"name": "أحمد", "phone": "+9665XXXXXXXX"}, "manager": {"name": "فراس", "phone": "+9665XXXXXXXX"}}` |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | The database (already used by the newsroom) |

`GET /api/config` returns `callsEnabled` and the callee **names** only, so the page can show the button and the list.

## Why the page polls (and the limit that follows)

The status endpoint advances the call and publishes on approval when it is read. The page reads it every 2.5 s, so **the page must stay open until the call ends** for the automatic publish to happen. To publish even when nobody watches, use ElevenLabs' **post-call webhook** instead (file 04).
