/* The spoken books: the repository's store brought to the production bucket — only what the bucket lacks is fetched
   from LFS and uploaded — and a book with no recordings yet spoken here, each recording landing in the bucket the
   moment it is done (./tts.mts --all); then the voice's weights into the models bucket, the browser's fallback
   (./setup.mts --mirror). Off unless TTS=1: speaking a library takes hours, longer than a deploy is allowed. */
import { fileURLToPath } from 'node:url'
import { mirrorEngineModels, enginesWithModels, mirrorVoiceClips, clipsOf } from './engine-models.mjs'
const here = (f: string) => fileURLToPath(new URL(f, import.meta.url))

export default [{
  key: 'tts', title: 'The spoken books', phase: 'after', module: 'tts', after: ['funnels-run'],
  when: (env: { TTS: string; }) => env.TTS === '1', whenText: 'TTS is not 1',
  inputs: ['content/books/**', 'content/companions/**', 'audio/books/**'],
  needs: { env: ['SUPABASE_SERVICE_ROLE_KEY', 'VITE_SUPABASE_URL'], tools: ['git-lfs'], packages: ['onnxruntime-node', 'ffmpeg-static'] },
  run: ({ script }: any) => script(here('./tts.mjs'), ['--all']) && script(here('./setup.mjs'), ['--mirror']),
}, {
  /* a site engine's model files and the voice clips the site can be read in, into the site's models bucket, each once
     (./engine-models.mts): the browser's fallback when the origin does not answer. Every deploy, for a site with either;
     a deploy after the first finds them there and copies nothing */
  key: 'tts-engine-models', title: "The site engines' model files and voice clips", phase: 'after', module: 'tts', after: ['funnels-run'],
  when: (_env: any, site: any) => Object.keys(enginesWithModels(site)).length > 0 || clipsOf(site?.root, site).length > 0,
  whenText: 'no engine lists model files (tts.engines.<key>.models) and no voice has a clip',
  needs: { env: ['SUPABASE_SERVICE_ROLE_KEY', 'VITE_SUPABASE_URL'] },
  run: async ({ site, env, log }: any) => {
    const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL || '', key = env.SUPABASE_SERVICE_ROLE_KEY || ''
    await mirrorEngineModels({ url, key, engines: enginesWithModels(site), log })
    await mirrorVoiceClips({ url, key, clips: clipsOf(site?.root, site), log })
  },
}]
