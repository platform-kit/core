/* The build's own rule file (build/nginx.mjs, openspec: serve-with-nginx): dist/_redirects, and dist/_headers beside it (build/headers.mts), the site's merged rules with
   the backend's address filled in — what `platformkit serve` and the nginx deploy read */
export default {
  key: 'served-rules', title: 'The rule file the site is served by', phase: 'site', after: ['prerender', 'service-worker', 'host-config'],
  inputs: ['_redirects', '_headers', 'platformkit.config.{js,ts}'],
  run: async ({ env, site }: any) => { const { writeServedRules } = await import('../nginx.mjs'); await writeServedRules(site.root || process.cwd(), env) },
}
