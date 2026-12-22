/*
 * tts-speak (openspec: article-tts): one part of an article's or book's words as a shared MP3 from the site's speech
 * provider. The logic is handler.ts; here it meets the audio bucket, the signed-in user and the provider key (which
 * never leaves this function). The reader's player joins the parts.
 */
import { admin, cors, getUser, preflight } from '@pk/core/lib.ts'
import { serve } from '@pk/core/serve.ts'
import config from '@pk/core/tts-config.ts'
/* the site's own speech adapter (tts.provider.adapter), or null for the kit's OpenAI-compatible one (openai.ts) */
import adapter from '@pk/core/tts-adapter.ts'
import { createTtsSpeak } from './handler.ts'

const BUCKET = 'audio'
const provider = config.provider

const handle = createTtsSpeak({
  provider,
  adapter,
  apiKey: provider ? Deno.env.get(provider.apiKeyEnv) || '' : '',
  userOf: (req) => getUser(req),
  headers: cors,
  store: {
    async exists(path) {
      const folder = path.slice(0, path.lastIndexOf('/'))
      const name = path.slice(path.lastIndexOf('/') + 1)
      const { data, error } = await admin.storage.from(BUCKET).list(folder, { search: name, limit: 1 })
      if (error) throw new Error(`audio cache lookup failed: ${error.message}`)
      return !!data?.some((entry) => entry.name === name)
    },
    async read(path) {
      const { data, error } = await admin.storage.from(BUCKET).download(path)
      if (error || !data) return null
      return new Uint8Array(await data.arrayBuffer())
    },
    upload: (path, bytes, metadata, type) => admin.storage.from(BUCKET).upload(path, bytes, {
      contentType: path.endsWith('.json') ? 'application/json' : type || 'audio/mpeg', cacheControl: '31536000', upsert: false, metadata,
    }),
    /* the path alone: the function's own address for the bucket is the stack's inside one (http://kong:8000,
       locally), which no browser resolves; the player puts its public address in front */
    publicUrl: (path) => admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl.replace(/^https?:\/\/[^/]+/, ''),
  },
})

serve(async (req) => preflight(req) || handle(req))
