/* The service worker (build/service-worker.mjs, openspec: caching): dist/sw.js from the built files, after the pages and
   before the rule file; serviceWorker: false writes the worker that removes an earlier one */
export default {
  key: 'service-worker', title: 'The service worker', phase: 'site', after: ['prerender'],
  inputs: ['platformkit.config.{js,ts}'],
  run: async ({ site }: any) => {
    const path = await import('node:path')
    const { writeServiceWorker } = await import('../service-worker.mjs')
    const { serviceWorkerOf } = await import('../site.mjs')
    await writeServiceWorker(path.join(site.root || process.cwd(), 'dist'), { enabled: serviceWorkerOf(site) })
  },
}
