import { admin, cors, json, preflight } from '../_shared/lib.ts'
import { serve } from '../_shared/serve.ts'

const trim = (s: unknown, n = 4000) => String(s ?? '').slice(0, n)

serve(async (req) => {
  const pf = preflight(req)
  if (pf) return pf
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)
  let body: any = null
  try { body = await req.json() } catch { return json({ error: 'invalid json' }, 400) }
  const fingerprint = trim(body?.fingerprint, 200)
  const message = trim(body?.message, 2000)
  if (!message) return json({ error: 'message required' }, 400)
  const source = trim(body?.source || 'browser', 20)
  const payload = {
    ...((body?.payload && typeof body.payload === 'object') ? body.payload : {}),
    at: new Date().toISOString(),
    ua: trim(req.headers.get('user-agent') || '', 500),
  }
  const { data, error } = await (admin as any).rpc('record_bug_report', {
    p_fingerprint: fingerprint,
    p_source: source,
    p_message: message,
    p_stack: trim(body?.stack, 12000),
    p_function: null,
    p_route: trim(body?.route, 500),
    p_payload: payload,
  })
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } })
  return json({ ok: true, id: data })
})

