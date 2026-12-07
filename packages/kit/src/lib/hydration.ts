/* THE TAKE-OVER (openspec: static-rendering). True while the browser hydrates a page the server rendered (theme/src/app.ts
   sets it around the mount). Anything that would draw differently for this visitor than for the server — an A/B test's
   variant — draws the server's version while this is true and its own once it turns false, so the take-over finds the
   page it expects and the visitor's own version arrives as an ordinary change. */
import { ref } from 'vue'

export const hydrating = ref(false)

/* drawing the built page: on the server, or in the browser while it takes that page over */
export const building = () => typeof window === 'undefined' || hydrating.value
