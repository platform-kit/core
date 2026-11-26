/* A host's own file — dist/_redirects for Netlify, render.yaml for Render — from the site's rules and the pages it baked
   (build/host-config.mjs); only the hosts HOST_CONFIG names, none by default */
export default {
  key: 'host-config', title: 'The host\'s file', phase: 'site', after: ['prerender', 'rewrites'],
  when: (env: any) => !!String(env.HOST_CONFIG || '').trim(), whenText: 'HOST_CONFIG names no host',
  run: ({ script }: any) => script('host-config.mjs'),
}
