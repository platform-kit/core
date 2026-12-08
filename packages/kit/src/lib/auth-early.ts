/*
 * A MEMBER'S READS START WITH THE PAGE (openspec: page-delivery). A page baked for a guest stays hidden from a browser
 * holding a session until that person's own page is drawn (build/prerender-app.mts, memberGuard), and that waits on who
 * they are: their grants, their roles, their face. Asked only once the app had taken the page over, those reads came
 * after all of its code; asked here, from main.ts while the code is still arriving, they run beside it. auth.ts takes
 * each answer the first time it would ask, for the same person, and asks again for anything later.
 *
 *   start()             begins the reads when a session is stored; nothing for a guest
 *   early(kind, id)     the answer begun for this person (kind: entitlements | profile | face), once, or null
 */
const SESSION_KEY = /^sb-.+-auth-token$/
const begun: Record<string, Promise<any> | undefined> = {}
let forId: string | null = null

export function start() {
  let stored = false
  try { stored = Object.keys(localStorage).some((k) => SESSION_KEY.test(k)) } catch { /* no storage */ }
  if (!stored) return
  ;(async () => {
    const { supabase, configured } = await import('./supabase.js')
    if (!configured || !supabase) return
    const { data } = await supabase.auth.getSession()
    const s = data && data.session
    if (!s) return
    forId = s.user.id
    begun.entitlements = Promise.resolve(supabase.rpc('get_my_entitlements'))
    begun.profile = Promise.resolve(supabase.from('profiles').select('roles, role, email_verified_at, email, avatar, avatar_style, avatar_seed, avatar_options').eq('id', s.user.id).maybeSingle())
    begun.face = Promise.resolve(supabase.rpc('my_profile'))
  })().catch(() => { /* the app asks for itself */ })
}

export function early(kind: 'entitlements' | 'profile' | 'face', id: string | null | undefined): Promise<any> | null {
  const p = begun[kind]
  if (!p || !id || id !== forId) return null
  begun[kind] = undefined
  return p
}
