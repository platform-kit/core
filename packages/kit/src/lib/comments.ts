/*
 * COMMENTS, from the browser. One module for the page's own component and for the embed, because
 * they are the same conversation read the same way — the embed is not a second product, it is this
 * with a different host.
 *
 * Nothing here knows what a subject IS. A kind and an id go in; a thread comes back. Whether that
 * thread lives in the comments table or as a post in a forum channel is the database's business
 * (comments_on), and a caller that had to know would be a caller that could get it wrong.
 */
import { supabase, configured } from './supabase.js'
import type { CommentLine, CommentCounts, CommentSubject, Said, Refused, Decided } from './comments/shapes.js'
export type { CommentLine, CommentCounts, CommentSubject, QueuedComment, Said, Refused, Decided } from './comments/shapes.js'

const on = () => !!supabase && configured

/* the thread, oldest first. A withdrawn comment comes back with a null body and is kept as a
   placeholder: a conversation with holes in it reads as one somebody has tampered with. */
export async function commentsOn(kind: string, subject: string, limit = 200): Promise<CommentLine[]> {
  if (!on()) return []
  const { data, error } = await supabase!.rpc('comments_on', { p_kind: kind, p_subject: subject, p_limit: limit })
  return error ? [] : ((data as CommentLine[] | null) || [])
}

/* how many, for a listing. One call for fifty things, which is what a count badge needs and what
   Disqus's own count script asks for. */
export async function commentCounts(kind: string, subjects: string[] = []): Promise<CommentCounts> {
  if (!on() || !subjects.length) return {}
  const { data, error } = await supabase!.rpc('comment_counts', { p_kind: kind, p_subjects: subjects })
  return error ? {} : ((data as CommentCounts | null) || {})
}

/* SAYING SOMETHING. The title and the address are only ever used where the subject does not exist
   yet and its KIND is open — an embed naming the page it is on. Everything of the site's own is
   projected and already has both. A caller may name a thread; it may not rename one. */
export async function say(kind: string, subject: string, body: string, parent: string | null = null, title: string | null = null, href: string | null = null): Promise<Said | { error?: undefined }> {
  if (!on()) return { error: 'offline' }
  const { data, error } = await supabase!.rpc('comment_say', {
    p_kind: kind, p_subject: subject, p_body: body, p_parent: parent, p_title: title, p_href: href,
  })
  return error ? { error: error.message } : ((data as Said | null) || {})
}

export async function unsay(id: string): Promise<Refused | { error?: undefined; ok?: true }> {
  if (!on()) return { error: 'offline' }
  const { data, error } = await supabase!.rpc('comment_unsay', { p_comment: id })
  return error ? { error: error.message } : ((data as Refused | { ok: true } | null) || {})
}

/* A MODERATOR'S DECISION on one comment: publish a held one, or refuse a held one / remove a live
   one (the same act — the database records which it was). The database checks they may. */
export async function decide(id: string, yes: boolean): Promise<Decided | { error?: string }> {
  if (!on()) return { error: 'offline' }
  const { data, error } = await supabase!.rpc(yes ? 'comment_approve' : 'comment_refuse', { p_comment: id })
  return error ? { error: error.message } : ((data as Decided | null) || {})
}

/* ---------------------------------------------------------------------------------------------
 * WHAT CAN BE DONE WITHOUT WRITING A REPLY. Both go straight at the tables: the policies decide
 * whether the surface takes them and whether this person may (signal_may), so there is nothing for
 * a function to add and nothing here that could be got wrong in a second place.
 * ------------------------------------------------------------------------------------------- */

/* an emoji, several per person. Pressing one already left takes it back. */
export async function react(id: any, emoji: any, on_ = true, surface = 'comment') {
  if (!on()) return { error: 'offline' }
  const me = (await supabase!.auth.getUser()).data.user
  if (!me) return { error: 'sign-in' }
  const row = { surface, target_id: id, user_id: me.id, emoji }
  const { error } = on_
    ? await supabase!.from('reactions').insert(row)
    : await supabase!.from('reactions').delete().match(row)
  return error ? { error: error.message } : { ok: true }
}

/* UP OR DOWN, ONE PER PERSON. `next` is what the press comes to (voteAfter in comments/model.js
   works it out): 0 withdraws, and the row goes rather than being kept at nought — a vote nobody
   holds is not a vote of nought, it is no vote. */
export async function vote(id: any, next: any, surface = 'comment') {
  if (!on()) return { error: 'offline' }
  const me = (await supabase!.auth.getUser()).data.user
  if (!me) return { error: 'sign-in' }
  const key = { surface, target_id: id, user_id: me.id }
  const { error } = next
    ? await supabase!.from('votes').upsert({ ...key, vote: next }, { onConflict: 'surface,target_id,user_id' })
    : await supabase!.from('votes').delete().match(key)
  return error ? { error: error.message } : { ok: true }
}

/* WHAT THIS CONVERSATION IS, before its lines: whether it exists at all, whether this reader may
   join it, and — where it is also a post in the community — the address of that post. One read, so
   a component that draws a thread needs to know nothing about kinds, channels or policies.
   Null means the thing takes no comments, which is not an error: most things do not. */
export async function commentSubject(kind: string, subject: string): Promise<CommentSubject | null> {
  if (!on()) return null
  const { data, error } = await supabase!.rpc('comment_subject', { p_kind: kind, p_subject: subject })
  return error ? null : ((data as CommentSubject | null) || null)
}
