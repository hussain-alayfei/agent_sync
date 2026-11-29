# 1. The ElevenLabs agent

## Settings

| Setting | Value | Why |
|---|---|---|
| Name | `Newsroom Agent Call` | Tags `news-demo`, `newsroom` |
| Language | `ar` | No language detection, so no language picker |
| LLM | `gemini-3.1-flash-lite`, temperature 0.2 | Fastest and most stable on real phone calls in earlier tests (first reply ≈ 0.4–0.7 s); 0.2 keeps it on script |
| Voice model | `eleven_v4`, stability 0.5, similarity 0.75 | The manager's choice for all agents |
| Voice | A Saudi voice from your workspace | The demo uses a designed Najdi voice. Pick by ear; voices do not move between workspaces |
| Speech recognition | Scribe (default) | |
| Turn-taking | `turn_eagerness: normal`, `turn_timeout: 10` | Gives the editor time to answer |
| Backchannels that must not interrupt | إي، إيه، نعم، أيوه، تمام، طيب، آها، صح، أوكي، OK | Without these, short words like «إيه» cut the agent off and it restarts its sentence |
| Max call length | 180 s | An approval should take under a minute |
| Built-in tool | `end_call` | API-created agents do not get it automatically |
| Data collection | `decision` (string, enum approve / reject / hold) and `note` (string) | The backend reads these after the call |

## Dynamic variables (sent with every call)

| Variable | Filled by the backend with |
|---|---|
| `{{callee_name}}` | The editor's name from the callee list |
| `{{headline}}` | The story title (or the first phrase of the story) |
| `{{summary}}` | The story, cut to about 350 characters at a sentence end |

The agent greets with: «هلا {{callee_name}}، معك وكيل غرفة الأخبار. عندنا خبر جاهز ونبي اعتمادك قبل ما ينزل على الهواء، وقتك يسمح؟»

## The prompt

The live prompt is [code/system-prompt.md](code/system-prompt.md) (about 1,000 characters). Its shape follows the ElevenLabs prompting guide: Personality, the story, Goal (numbered steps), Style, Guardrails. The two rules that matter most:

- **One yes/no question:** «نعتمده للنشرة الحين؟». Yes words approve; «لا» leads to «نرفضه ولا نأجله؟». A three-way question («نعتمده ولا نرفضه ولا نأجله؟») failed on the first real call: the editor answered «صحيح», which answers nothing, and the call ended on hold.
- **Approval only as a yes to that question.** If the answer is unclear, ask once, then leave it on hold.

## Create or update it with the CLI

Needs the ElevenLabs CLI logged into your workspace (`npx -y @elevenlabs/cli@latest auth login`, then `user get` to check the workspace).

```bash
node code/create-agent.mjs --dry-run          # validate only
node code/create-agent.mjs                    # create; writes agent.json with the new id
node code/create-agent.mjs --update <agent_id> # push prompt or settings changes to an existing agent
```

The script reads `system-prompt.md`, builds the full agent JSON, and pipes it into `agents create` or `agents update`. Change the voice id in the script to a voice in your workspace first.

**Always read the agent back after a change**, because some fields are silently dropped:

```bash
npx -y @elevenlabs/cli@latest agents get --params '{"agent_id":"<id>"}'
```

Check: `conversation_config.tts.model_id`, `tts.voice_id`, `agent.prompt.llm`, `agent.prompt.prompt`, `platform_settings.data_collection`.

Known CLI quirk: `conversation_config.agent.dynamic_variables` (default values) is rejected by the CLI schema ("DynamicVariablesConfig-Input not found"). It is not needed: the values are sent with each call.

## Edit the prompt

1. Edit [code/system-prompt.md](code/system-prompt.md). Keep it under about 1,800 characters (`wc -m`).
2. `node code/create-agent.mjs --update <agent_id>`.
3. Read the agent back.
4. Test with text first (file 05), then one real call. Change one thing per real call.

You can also edit it in the ElevenLabs dashboard (Agents → Newsroom Agent Call → Agent → System prompt), but then copy it back into `system-prompt.md` so the file stays the source of truth. If the dashboard shows an unsaved draft, do not publish it without reading it: an old draft once reintroduced a wrong name.

## Writing rules that worked on real calls

- Goals, not fixed lines: fixed lines made the agent repeat itself word for word.
- One question per turn, short sentences, numbers as words.
- Name the dialect with examples («أبشر»، «الحين»، «طيب») and forbid the words that pull it to another dialect («شلونك»، «شو»).
- No audio tags at the start of replies: a tag fragment streamed before its closing bracket gets spoken.
- End the call in the same reply as the goodbye, so the agent does not wait on a silent line.
