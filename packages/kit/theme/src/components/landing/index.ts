/*
 * The sections a landing page can be assembled from. A page's markdown names
 * them by key, with props; anything not in this list is skipped with a warning
 * in dev, so a typo in a page never takes the page down.
 *
 * EACH SECTION IS ITS OWN CHUNK (openspec: page-delivery). A page loads the sections it names, and the data they read,
 * before it is drawn or taken over (preloadSections, called through LandingPage's preload by lib/page-code.ts); a
 * section no page of the route names is never fetched.
 */
import { moduleOn } from 'platformkit/lib/modules.js'
import { defineAsyncComponent } from 'vue'
const lazy = (load: () => Promise<any>) => defineAsyncComponent(load)
const LandingHero = lazy(() => import('./LandingHero.vue'))
const LandingMarquee = lazy(() => import('./LandingMarquee.vue'))
const LandingHow = lazy(() => import('./LandingHow.vue'))
const LandingClose = lazy(() => import('./LandingClose.vue'))
const LandingLibrary = lazy(() => import('./LandingLibrary.vue'))
const LandingCoaching = lazy(() => import('./LandingCoaching.vue'))
const LandingCreator = lazy(() => import('./LandingCreator.vue'))
const LandingPricing = lazy(() => import('./LandingPricing.vue'))
const LandingForm = lazy(() => import('./LandingForm.vue'))
const LandingLogos = lazy(() => import('./LandingLogos.vue'))
const LandingFeatures = lazy(() => import('./LandingFeatures.vue'))
const LandingSplit = lazy(() => import('./LandingSplit.vue'))
const LandingStats = lazy(() => import('./LandingStats.vue'))
const LandingTestimonials = lazy(() => import('./LandingTestimonials.vue'))
const LandingFAQ = lazy(() => import('./LandingFAQ.vue'))
const LandingTeam = lazy(() => import('./LandingTeam.vue'))
const LandingCompare = lazy(() => import('./LandingCompare.vue'))
const LandingGallery = lazy(() => import('./LandingGallery.vue'))
const LandingVideo = lazy(() => import('./LandingVideo.vue'))
const LandingProse = lazy(() => import('./LandingProse.vue'))
const LandingTimeline = lazy(() => import('./LandingTimeline.vue'))
const LandingBento = lazy(() => import('./LandingBento.vue'))
const LandingQuote = lazy(() => import('./LandingQuote.vue'))
const LandingContact = lazy(() => import('./LandingContact.vue'))
const LandingCta = lazy(() => import('./LandingCta.vue'))
const LandingSteps = lazy(() => import('./LandingSteps.vue'))
const LandingNewsletter = lazy(() => import('./LandingNewsletter.vue'))
const LandingIntegrations = lazy(() => import('./LandingIntegrations.vue'))
const LandingPerks = lazy(() => import('./LandingPerks.vue'))
const LandingDivider = lazy(() => import('./LandingDivider.vue'))
const LandingAnnouncement = lazy(() => import('./LandingAnnouncement.vue'))
const LandingCountdown = lazy(() => import('./LandingCountdown.vue'))
const LandingBeforeAfter = lazy(() => import('./LandingBeforeAfter.vue'))
const LandingShowcase = lazy(() => import('./LandingShowcase.vue'))
const LandingCarousel = lazy(() => import('./LandingCarousel.vue'))
const LandingTabs = lazy(() => import('./LandingTabs.vue'))
const LandingFooter = lazy(() => import('./LandingFooter.vue'))
import { modules } from '#site'
import { SECTIONS as SITE_SECTIONS, STAGES } from '#site/landing'   /* the site's own section types (platformkit.config.js landing.sections) */

export const SECTIONS: any = {
  Hero: LandingHero,
  Marquee: LandingMarquee,
  How: LandingHow,
  Close: LandingClose,
  Library: LandingLibrary,
  Coaching: LandingCoaching,
  Creator: LandingCreator,
  Pricing: LandingPricing,
  Logos: LandingLogos,
  Features: LandingFeatures,
  Split: LandingSplit,
  Stats: LandingStats,
  Testimonials: LandingTestimonials,
  FAQ: LandingFAQ,
  Team: LandingTeam,
  Compare: LandingCompare,
  Gallery: LandingGallery,
  Video: LandingVideo,
  Prose: LandingProse,
  Timeline: LandingTimeline,
  Bento: LandingBento,
  Quote: LandingQuote,
  Contact: LandingContact,
  Cta: LandingCta,
  Steps: LandingSteps,
  Newsletter: LandingNewsletter,
  Integrations: LandingIntegrations,
  Perks: LandingPerks,
  Divider: LandingDivider,
  Announcement: LandingAnnouncement,
  Countdown: LandingCountdown,
  BeforeAfter: LandingBeforeAfter,
  Showcase: LandingShowcase,
  Carousel: LandingCarousel,
  Tabs: LandingTabs,
  Footer: LandingFooter,
  ...(moduleOn('store') ? { Products: defineAsyncComponent(() => import('./LandingProducts.vue')), Spotlight: defineAsyncComponent(() => import('./LandingSpotlight.vue')), Collections: defineAsyncComponent(() => import('./LandingCollections.vue')) } : {}),   /* the store's own, with the module on: the products, one in the spotlight, the collections — their own chunks */
  ...(moduleOn('articles') ? { Articles: defineAsyncComponent(() => import('./LandingArticles.vue')) } : {}),   /* the latest articles: the articles module's section, its own chunk */
  ...(moduleOn('forms') ? { Form: LandingForm } : {}),   /* a form inline: the forms module's door */
  ...(moduleOn('models') ? { Entries: defineAsyncComponent(() => import('./LandingEntries.vue')) } : {}),   /* a content model's entries: the models module's section, its own chunk */
  ...SITE_SECTIONS,
}
export const SECTION_NAMES = Object.keys(SECTIONS)

/*
 * The looks (src/lib/look.js): each names the skins it wears — the sections built
 * differently from their base markup (skins/index.js). Both looks wear the same
 * design; a look is a palette. A section a look does not name renders the base.
 * The markdown is the same for every look.
 */
import { SKINS_BY_LOOK } from '#site/landing'   /* each look's skins, from platformkit.config.js */

export const LOOKS: any = SKINS_BY_LOOK

/* the component for a section under a look */
export function resolve(name: string|number, look: string|number) {
  const skins = LOOKS[look]
  return (skins && skins[name]) || SECTIONS[name] || null
}

/* the code of the sections given ({ component, props } as a page lists them), under a look, and of the stage a hero
   names, fetched before the page is drawn: an async component whose code is in is drawn at once, on the server and in
   the take-over alike */
export function preloadSections(sections: Array<{ component?: any; props?: any }>, look: string|number): Promise<unknown> {
  const comps = new Set<any>()
  for (const s of sections) {
    if (!s) continue
    comps.add(resolve(s.component, look))
    const kind = s.props && s.props.visual && s.props.visual.kind
    if (kind && (STAGES as any)[kind]) comps.add((STAGES as any)[kind])
  }
  return Promise.all([...comps].filter((c: any) => c && c.__asyncLoader && !c.__asyncResolved).map((c: any) => c.__asyncLoader().catch(() => {})))
}
