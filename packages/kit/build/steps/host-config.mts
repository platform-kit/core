/* The host's rules (build/host-config.mjs, openspec: host-rules): every build lists the rules the host needs, in order;
   it writes dist/_redirects where HOST_CONFIG names netlify, and sets the Render service's through Render's API where
   RENDER_API_KEY is in its environment */
export default {
  key: 'host-config', title: 'The host\'s rules', phase: 'site', after: ['prerender', 'rewrites'],
  run: ({ script }: any) => script('host-config.mjs'),
}
