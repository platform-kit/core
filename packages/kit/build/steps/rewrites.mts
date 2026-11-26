/* The host's rewrite rules, from deploy/_redirects (the one list): the nginx template under deploy/nginx (build/rewrites.mjs);
   a host's own file — dist/_redirects, render.yaml — is the host-config step's, where HOST_CONFIG asks for it */
import fs from 'node:fs'
import path from 'node:path'
export default {
  key: 'rewrites', title: 'The rewrite rules', phase: 'site',
  when: (env: any, site: { root: any }) => fs.existsSync(path.join(site.root || process.cwd(), 'deploy', '_redirects')), whenText: 'the site keeps no deploy/_redirects',
  inputs: ['deploy/_redirects', 'platformkit.config.{js,ts}'],
  run: ({ script }: any) => script('rewrites.mjs'),
}
