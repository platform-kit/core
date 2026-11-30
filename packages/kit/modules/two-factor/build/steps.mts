/* The two-step sign-in policy a site declares, compiled against its catalogue and made the row the database reads
   (./push.mts). The projection needs a database, so it waits for the deploy, as the courses' does. */
import { fileURLToPath } from 'node:url'

export default [{
  key: 'two-factor-push', title: 'The two-step sign-in policy, made real', phase: 'after', module: 'two-factor',
  after: ['push-catalog'],
  needs: { env: ['SUPABASE_SERVICE_ROLE_KEY'] },
  localProjection: true,
  inputs: ['content/two-factor.md'],
  run: ({ script }: any) => script(fileURLToPath(new URL('./push.mjs', import.meta.url))),
}]
