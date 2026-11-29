# Newsroom approval call

Before a story reaches the anchor, the newsroom phones an editor. A voice agent reads the headline and a short summary in natural Saudi (Najdi) Arabic and asks one question: **«نعتمده للنشرة الحين؟»** (approve it for the bulletin now?).

- **Yes** (إيه، أيوه، صح، تمام، اعتمد، موافق): the story goes to the anchor screens automatically.
- **No**: the agent asks «نرفضه ولا نأجله؟» (reject or hold?), and the story is not sent.
- **No answer, a silent line or anything unclear**: the story stays on hold and is not sent.

Everything runs from the website's backend. Nothing waits for Claude or a person at a computer.

## The pieces

| Piece | What it is | Where |
|---|---|---|
| Voice agent | ElevenLabs agent **"Newsroom Agent Call"**: Gemini 3.1 Flash Lite, `eleven_v4` voice, Najdi persona, 3-minute limit, returns a `decision` (approve / reject / hold) and a `note` | ElevenLabs workspace; config in [code/create-agent.mjs](code/create-agent.mjs), prompt in [code/system-prompt.md](code/system-prompt.md) |
| Phone line | A Twilio number imported into ElevenLabs (outbound calls) | ElevenLabs workspace → Phone numbers |
| Backend endpoint | `POST /api/call` starts the call; `GET /api/call?id=` reads its status and, on approval, publishes the story once | [code/call.js](code/call.js) (a Vercel function) |
| Database | Table `newsroom_calls` + four functions that check the publish key; one of them publishes exactly once | [code/newsroom_calls.sql](code/newsroom_calls.sql) (Supabase / Postgres) |
| Page | A "call for approval" button, live call steps, the decision and the call transcript | [code/page-snippet.html](code/page-snippet.html) |
| Callee list | Names and numbers in a server env var; the page only sees names | `CALLEES` env var |

## The flow

```mermaid
sequenceDiagram
    participant Ed as Editor's page (newsroom)
    participant BE as Newsroom backend (/api/call)
    participant DB as Database (newsroom_calls)
    participant EL as ElevenLabs (agent + Twilio line)
    participant Ph as Editor's phone
    participant AN as Anchor screens

    Ed->>BE: POST /api/call {callee, title, text, model} + publish key
    BE->>DB: newsroom_call_create (checks the key)
    BE->>EL: POST /v1/convai/twilio/outbound-call {agent, line, to, dynamic variables}
    EL-->>BE: conversation_id
    EL->>Ph: rings, speaks, listens
    loop every 2.5 s
        Ed->>BE: GET /api/call?id=…
        BE->>EL: GET /v1/convai/conversations/{id}
        BE->>DB: newsroom_call_set (status, decision, note)
    end
    Note over BE,DB: status done + decision approve
    BE->>DB: newsroom_call_publish (once) → publish_story
    DB-->>AN: new story (Realtime) → the anchor reads it
```

## Reference build (Hussain's demo, 2026-11-29)

| Item | Value |
|---|---|
| Agent | "Newsroom Agent Call", `agent_6201m8k2g2jce6j90d5agnw1hh0v` |
| Voice | "Samer - News Editor", `QaSKhhN6GEFGwd3z7rqW` (a designed Saudi voice in that workspace) |
| Phone line | Twilio, `phnum_2701m6nb8fmqfay80a2n88v4yza3` (label "Claude Caller") |
| Site | https://waha-newsroom.vercel.app (newsroom) → https://waha-news-anchor.vercel.app (anchor) |
| First real call | 75 s, worked end to end; the decision came out "hold" because the agent then asked a three-way question and the editor said only «صحيح». The question is now yes/no (see file 01) |

These IDs only exist in Hussain's workspace. In your workspace, create your own agent and line and use their IDs.
