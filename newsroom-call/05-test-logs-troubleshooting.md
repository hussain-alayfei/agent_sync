# 5. Testing, logs and troubleshooting

## Test without a phone call (free or cheap)

1. **Protections:** with a wrong or missing publish key, `POST /api/call` must return 401 and place no call; an unknown callee returns 400.
2. **Read the agent back** after every change (`agents get`): model, voice, prompt, data collection.
3. **Text test of the conversation:** ElevenLabs simulation tests (Agents → the agent → Tests, or `agents run_tests` in the CLI) play the editor in text. Cover: a clear yes («إيه اعتمده»), a no then hold, a no then reject, an unclear answer («صحيح» to the first question), and a remark («غيّر العنوان»). A simulation costs credits (≈ 650 credits in earlier runs); a text test passing does not prove a phone call works.

## Real call test

Only with the owner's OK, to a phone of someone who knows it is a test:

1. Open the newsroom page, enter the publish key, write a short story.
2. "اتصل للاعتماد". **Keep the page open until the result shows** (the page drives the automatic publish).
3. On the phone, answer the yes/no question clearly, in a quiet place.
4. Check the page shows the decision, and that the anchor screen starts reading on approval.

## Read what happened

From any machine with the key:

```bash
# last calls of the agent
curl -s "https://api.elevenlabs.io/v1/convai/conversations?agent_id=<id>&page_size=5" -H "xi-api-key: $ELEVENLABS_API_KEY"
# one call: status, transcript, decision, warnings, charges
curl -s "https://api.elevenlabs.io/v1/convai/conversations/<conversation_id>" -H "xi-api-key: $ELEVENLABS_API_KEY"
```

Look at: `status`, `metadata.termination_reason`, `metadata.warnings`, `transcript` (with per-turn LLM timing in `conversation_turn_metrics`), `analysis.data_collection_results`, and in `metadata.charging` the `tts_usage.total_characters` and `asr_usage.total_audio_input_seconds`.

Server logs: the hosting provider's function logs for `/api/call` (Vercel: `vercel logs <deployment>`). Database: the `newsroom_calls` row (status, decision, error, story_id).

## Known issues

| Symptom | What the data showed | What to do |
|---|---|---|
| **The phone rings, the line is completely silent** | 3 of 48 calls (≈ 1 in 16). `tts_usage.total_characters = 0` and `asr_usage.total_audio_input_seconds = 0`: the audio stream between Twilio and ElevenLabs never opened. No error is recorded; warning "Call ended without transcript". Not linked to agent edits (11 first-calls-after-an-edit were fine) | The cause sits in the Twilio media stream: check that call's SID in **Twilio Console → Monitor → Calls / Voice Insights**. Options: retry once automatically when a call ends with no agent message (the older `ring.py` did this), or try the agent's audio format `ulaw_8000` (Twilio's native format) and compare over many calls. A SIP trunk (file 03) removes Twilio from the path |
| Decision "hold" although the editor meant yes | The first build asked a three-way question; «صحيح» answered nothing | Fixed: one yes/no question. If it recurs, read the transcript: speech recognition may have heard a different word |
| Story approved but not sent | The page was closed before the call ended | Keep the page open, or move publishing to the post-call webhook (file 04). Reading `GET /api/call?id=` later also publishes it |
| The agent cuts itself off on «إيه», «تمام» | Backchannels counted as interruptions | Keep the `interruption_ignore_terms` list |
| A song or TV near the editor | Background speech was taken as the editor's voice in earlier tests | Answer from a quiet place; ElevenLabs has a background-speech filter worth trying |

## Costs measured (Hussain's demo, Pro workspace)

| Call | ElevenLabs credits |
|---|---|
| Normal 75-second approval call | 623 (≈ 490 per minute of call, LLM ≈ 16) |
| Silent 17-second call | 139 (charged even though nothing was said) |

Plus Twilio's per-minute rate. Each attempt costs money; budget a few real calls per change.
