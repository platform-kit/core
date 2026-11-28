/* The host's rules (build/host-config.mjs, openspec: host-rules): dist/_redirects where HOST_CONFIG names netlify, the
   Render service's rules set through Render's API where RENDER_API_KEY is in its environment; nothing otherwise */
export default {
  key: 'host-config', title: 'The host\'s rules', phase: 'site', after: ['prerender', 'rewrites'],
  when: (env: any) => !!String(env.HOST_CONFIG || '').trim() || !!env.RENDER_API_KEY, whenText: 'no HOST_CONFIG and no RENDER_API_KEY',
  run: ({ script }: any) => script('host-config.mjs'),
}
