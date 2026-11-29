// Creates (or, with --update <agent_id>, updates) the ElevenLabs agent "Newsroom Agent Call".
// It phones an editor to approve a story before it goes on air. The newsroom site starts the call
// itself (no Claude involved) and reads the decision from the conversation's data collection.
// Usage:  node create-agent.mjs [--dry-run] [--update <agent_id>]
// Needs the ElevenLabs CLI logged into your workspace (npx -y @elevenlabs/cli@latest auth login).
// Set VOICE_ID to a voice in your workspace (the default id below exists only in Hussain's workspace).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
// The CLI: a binary path in ELEVENLABS_CLI, or npx.
const cliCmd = process.env.ELEVENLABS_CLI ? [process.env.ELEVENLABS_CLI] : ['npx', '-y', '@elevenlabs/cli@latest']
const args = process.argv.slice(2)
const dry = args.includes('--dry-run')
const updateId = args.includes('--update') ? args[args.indexOf('--update') + 1] : null

const body = {
  name: 'Newsroom Agent Call',
  tags: ['news-demo', 'newsroom'],
  conversation_config: {
    agent: {
      first_message: 'هلا {{callee_name}}، معك وكيل غرفة الأخبار. عندنا خبر جاهز ونبي اعتمادك قبل ما ينزل على الهواء، وقتك يسمح؟',
      language: 'ar',
      prompt: {
        prompt: fs.readFileSync(path.join(dir, 'system-prompt.md'), 'utf8'),
        llm: 'gemini-3.1-flash-lite',
        temperature: 0.2,
        built_in_tools: { end_call: { type: 'system', name: 'end_call', description: '', params: { system_tool_type: 'end_call' } } }
      }
    },
    tts: { model_id: 'eleven_v4', voice_id: process.env.VOICE_ID || 'QaSKhhN6GEFGwd3z7rqW', stability: 0.5, similarity_boost: 0.75 },
    turn: {
      turn_timeout: 10,
      turn_eagerness: 'normal',
      // Backchannels must not cut the agent off (lesson from the Helem QA, 2026-11-08).
      interruption_ignore_terms: ['إي', 'إيه', 'نعم', 'أيوه', 'تمام', 'طيب', 'آها', 'صح', 'أوكي', 'OK']
    },
    conversation: { max_duration_seconds: 180 }
  },
  platform_settings: {
    data_collection: {
      decision: {
        type: 'string',
        enum: ['approve', 'reject', 'hold'],
        description: 'The editor\'s decision on the story. "approve" if the editor answered yes (إيه, أيوه, صح, صحيح, تمام, اعتمد, موافق) to the agent\'s question whether to approve it for the bulletin now. "reject" if they refused it. "hold" for later, unclear, no answer, no time, or anything else.'
      },
      note: {
        type: 'string',
        description: 'Any change or remark the editor asked for, in their words, in Arabic. Empty if none.'
      }
    }
  }
}

fs.writeFileSync(path.join(dir, 'agent-request.json'), JSON.stringify(body, null, 1))
const cmd = updateId
  ? ['agents', 'update', '--params', JSON.stringify({ agent_id: updateId }), '--json', '-']
  : ['agents', 'create', '--json', '-']
const r = spawnSync(cliCmd[0], [...cliCmd.slice(1), ...cmd, ...(dry ? ['--dry-run'] : [])], { input: JSON.stringify(body), encoding: 'utf8', shell: process.platform === 'win32' && !process.env.ELEVENLABS_CLI })
if (r.status !== 0) { console.log('FAILED', r.status, (r.stderr || r.stdout).slice(0, 800)); process.exit(1) }
if (dry) { console.log('dry run ok'); process.exit(0) }
const j = JSON.parse(r.stdout)
const id = updateId || j.agent_id
fs.writeFileSync(path.join(dir, 'agent.json'), JSON.stringify({ agent_id: id, name: body.name, voice_id: body.conversation_config.tts.voice_id, tts_model: 'eleven_v4', llm: 'gemini-3.1-flash-lite' }, null, 1))
console.log(updateId ? 'updated' : 'created', id)
