/*
 * The names a provider recording is kept under (openspec: article-tts), one file for the speech function, the build
 * that writes the allow-list, and the browser (lib/parts.ts), so the three never disagree. Pure: crypto.subtle only.
 *
 *   partKey(words)               a part's words, as the allow-list holds them: the list never carries the words
 *                                themselves, so a members-only item's text is not in the public bucket
 *   fileName(model, voice, key)  the file a part is saved as, per model and voice
 *   allowedPath(kind, slug)      the item's allow-list: { parts: [partKey, ...] }, in order
 *   voiceFolder(service, voice)  the folder a service's voice is kept in: the voice alone for the cloud service the
 *                                settings of before called `provider`, so its recordings keep their names
 *   providerPath(kind, slug, folder, file)  where that file is
 */
const hex = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32)

export const partKey = (words: string) => hex(words.trim())
export const fileName = (model: string, voice: string, key: string) => hex([model, voice, key].join('\n'))
export const safeName = (value: unknown) => String(value || '').replace(/[^a-zA-Z0-9._-]/g, '')
export const allowedPath = (kind: string, slug: string) => `allowed/${safeName(kind)}/${safeName(slug)}.json`
export const providerPath = (kind: string, slug: string, voice: string, file: string) => `provider/${safeName(kind)}/${safeName(slug)}/${safeName(voice)}/${file}.mp3`
export const voiceFolder = (service: string, voice: string) => (!service || service === 'provider' ? voice : `${service}.${voice}`)
