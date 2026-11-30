/* everything two-step sign-in is lives in this folder (openspec: two-factor-auth, modules-as-packages) */
import type { ModuleDeclaration } from '../../build/modules/manifest.mjs'

export default {
  key: 'two-factor', what: 'two-step sign-in: who may turn it on, and who must use it where', needs: 'a person\'s apps and the site\'s policy live in the backend',
  static: false, git: true, cloud: true,
  owns: {
    steps: ['two-factor-push'],
  },
} satisfies ModuleDeclaration
