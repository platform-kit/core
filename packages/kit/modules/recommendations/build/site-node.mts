/* #site/recommendations under Node: the contract's defaults (the site knows nothing of the reader) */
export const signals = (): unknown => null
/* topic slugs with what each is worth to an ad, over and above what the reader opened */
export const weights = (): Record<string, number> | Promise<Record<string, number>> => ({})
/* whatever the site must read before its answers are true (a signed-in reader's rows, say) */
export const load = (): void | Promise<void> => {}
/* changes when the site's answers change; a Vue ref in the app */
export const revision: { value: number } = { value: 0 }
/* the kit does not offer an empty lane: see RECOMMENDATIONS in build/site.mjs */
export const invites = () => false
export const hubBooks = (): string[] | null => null
