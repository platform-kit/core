/* the page table the kit's Vite plugin composes for a site (vite/index.mts pageTable; openspec: modules-as-packages) */
declare module '#site/page-tests' {
  import type { PageRow } from 'platformkit/lib/pages.js'
  export const PAGE_TESTS: PageRow[]
}
declare module '#site/pages' {
  import type { PageRow } from 'platformkit/lib/pages.js'
  import type { Component } from 'vue'
  export const PAGES: Array<PageRow & { component: Component | null }>
}
declare module '#site/share-records' {
  /* a kind a module draws share cards for, and the loader that answers an id (core's share-record slot) */
  export const SHARE_RECORDS: Record<string, () => Promise<(id: string) => Promise<{ title?: string, description?: string, image?: string } | null>>>
}
declare module '#site/admin-screens' {
  import type { Component } from 'vue'
  export const SCREENS: Record<string, Component>
  /* a rail section; one with tabOf joins that item's tabs instead of the rail */
  export const SECTIONS: Array<{ key: string, sec?: string, module: string, after?: string, icon?: string, needs?: string, live?: boolean, afterItem?: string, beforeItem?: string, tabOf?: string }>
  /* the screens handed the rest of the admin path as `name`, and the ones drawn without the dashboards' frame */
  export const PATHED: string[]
  export const BARE: string[]
}
declare module '#site/media-renderers' {
  import type { Component } from 'vue'
  export const CAPTION_RENDERERS: Record<string, Component>
  export const CAPTION_RENDERER_KEYS: string[]
}
declare module '#site/tts-engines' {
  /* the site's own in-browser speech engines, by key, each module fetched when first heard (modules/tts/lib/engines.ts) */
  export const engines: Record<string, () => Promise<{ default?: unknown, createEngine?: unknown }>>
  /* each engine's model files (tts.engines.<key>.models): the origin's address, the names, the folder of the site's copy */
  export const models: Record<string, { base: string, files: string[], folder: string }>
}
