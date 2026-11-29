// Approval call before air, run by the newsroom site itself (no Claude in the loop).
//
//   POST /api/call  {callee, title, text, model}   header x-publish-key
//        → the ElevenLabs agent "Newsroom Agent Call" phones the chosen editor through the workspace's
//          Twilio line, reads the headline and a short summary, and asks: approve, reject or hold.
//        ← {ok, id}
//
//   GET  /api/call?id=<id>                          header x-publish-key
//        ← {ok, call: {status, decision, note, story_id, transcript, ...}}
//        Each read refreshes the call from ElevenLabs. When the call is done and the editor approved,
//        the story is sent to the anchor screens (once, however often this is read).
//
// Callees are a fixed list in the CALLEES env var: {"<id>": {"name": "…", "phone": "+966…"}}.
// Phone numbers never reach the browser. Every database step checks the publish key.
const MODELS = ['eleven_v4', 'eleven_v4_turbo', 'eleven_v3', 'eleven_flash_v2_5']
const EL = 'https://api.elevenlabs.io/v1/convai'
const STATUS = { initiated: 'ringing', 'in-progress': 'in_call', processing: 'processing', done: 'done', failed: 'failed' }

function callees () {
  try { return JSON.parse(process.env.CALLEES || '{}') } catch { return {} }
}

async function rpc (fn, body) {
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: process.env.SUPABASE_ANON_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  })
  const out = await r.json().catch(() => null)
  if (!r.ok) {
    const e = new Error(/invalid publish key/.test(out?.message || '') ? 'wrong publish key' : (out?.message || `${fn} failed`))
    e.status = /invalid publish key/.test(out?.message || '') ? 401 : 502
    throw e
  }
  return out
}

async function el (path, body) {
  const r = await fetch(EL + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  })
  const out = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(out?.detail?.message || out?.detail || `ElevenLabs ${r.status}`), { status: 502 })
  return out
}

// The agent gets a short summary, not the whole story: the first sentences up to about 350 characters.
function summary (text) {
  if (text.length <= 350) return text
  const cut = text.slice(0, 350)
  const end = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('،'), cut.lastIndexOf('؛'))
  return (end > 120 ? cut.slice(0, end + 1) : cut) + ' …'
}

function clean (v) {
  const s = String(v ?? '').trim()
  return !s || ['none', 'null', 'empty', 'n/a', 'لا يوجد'].includes(s.toLowerCase()) ? null : s
}

async function start (req, res, key) {
  const body = req.body || {}
  const list = callees()
  const who = list[body.callee]
  if (!who?.phone) return res.status(400).json({ error: 'unknown callee' })
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  if (!text || text.length > 3000) return res.status(400).json({ error: 'text missing or longer than 3000 characters' })
  const title = String(body.title || '').trim().slice(0, 200)
  const model = MODELS.includes(body.model) ? body.model : 'eleven_v4'

  const id = await rpc('newsroom_call_create', { p_key: key, p_callee: body.callee, p_callee_name: who.name || '', p_title: title, p_text: text, p_model: model })
  try {
    const started = await el('/twilio/outbound-call', {
      agent_id: process.env.NEWSROOM_AGENT_ID,
      agent_phone_number_id: process.env.NEWSROOM_PHONE_NUMBER_ID,
      to_number: who.phone,
      conversation_initiation_client_data: {
        dynamic_variables: { callee_name: who.name || 'أستاذ', headline: title || text.split(/[.،\n]/)[0].slice(0, 120), summary: summary(text) }
      }
    })
    if (!started.success || !started.conversation_id) throw Object.assign(new Error(started.message || 'call not started'), { status: 502 })
    await rpc('newsroom_call_set', { p_key: key, p_id: id, p_status: 'ringing', p_conversation_id: started.conversation_id })
  } catch (e) {
    await rpc('newsroom_call_set', { p_key: key, p_id: id, p_status: 'failed', p_error: String(e.message).slice(0, 300) }).catch(() => {})
    throw e
  }
  res.status(200).json({ ok: true, id })
}

async function status (req, res, key) {
  const id = Number(req.query.id)
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id missing' })
  let call = await rpc('newsroom_call_get', { p_key: key, p_id: id })
  if (!call) return res.status(404).json({ error: 'call not found' })
  let transcript = []

  if (call.conversation_id && !['done', 'failed'].includes(call.status)) {
    const c = await el(`/conversations/${call.conversation_id}`)
    const st = STATUS[c.status] || call.status
    transcript = (c.transcript || []).filter(t => t.message).map(t => ({ role: t.role, message: t.message }))
    let decision = null; let note = null; let error = null
    if (st === 'done') {
      const results = c.analysis?.data_collection_results || {}
      decision = clean(results.decision?.value)
      decision = ['approve', 'reject', 'hold'].includes(decision) ? decision : 'hold'
      note = clean(results.note?.value)
      // Nobody spoke back: an unanswered call is never an approval.
      if (!transcript.some(t => t.role === 'user')) { decision = 'hold'; error = 'no answer' }
    }
    if (st === 'failed') error = 'the call failed or was not answered'
    if (st !== call.status || decision) {
      await rpc('newsroom_call_set', { p_key: key, p_id: id, p_status: st, p_decision: decision, p_note: note, p_error: error })
      call = await rpc('newsroom_call_get', { p_key: key, p_id: id })
    }
  } else if (call.conversation_id) {
    const c = await el(`/conversations/${call.conversation_id}`).catch(() => null)
    transcript = (c?.transcript || []).filter(t => t.message).map(t => ({ role: t.role, message: t.message }))
  }

  if (call.status === 'done' && call.decision === 'approve' && !call.story_id) {
    const storyId = await rpc('newsroom_call_publish', { p_key: key, p_id: id })
    call = { ...call, story_id: storyId }
  }
  const { text, ...safe } = call
  res.status(200).json({ ok: true, call: safe, transcript })
}

export default async function handler (req, res) {
  res.setHeader('cache-control', 'no-store')
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-headers', 'content-type, x-publish-key')
  if (req.method === 'OPTIONS') return res.status(204).end()
  const key = req.headers['x-publish-key']
  if (!key) return res.status(401).json({ error: 'publish key missing' })
  if (!process.env.NEWSROOM_AGENT_ID || !process.env.NEWSROOM_PHONE_NUMBER_ID || !process.env.ELEVENLABS_API_KEY) {
    return res.status(503).json({ error: 'calls are not set up on the server' })
  }
  try {
    if (req.method === 'POST') return await start(req, res, key)
    if (req.method === 'GET') return await status(req, res, key)
    res.status(405).json({ error: 'GET or POST only' })
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message })
  }
}
