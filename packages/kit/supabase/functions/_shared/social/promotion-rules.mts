/*
 * THE MONEY RULES OF A PAID PROMOTION (openspec: social-promotion) — pure, so the function and its tests share them.
 *
 * Amounts are in the ad account's minor units (cents for USD). A promotion runs for `daysOf` days: its length rounded
 * up, never less than one. A daily budget can spend that budget every day it runs; a total budget is spent once — the
 * most it can spend, which a person confirms before anything reaches the network. For the site's limit per day a total
 * budget counts as an even share of each day. The calendar days a promotion touches are its UTC dates from the day it
 * starts to the day it ends, the same days public.social_promotion_committed_on counts it on.
 */
const DAY = 86400e3

export type Budgeted = { budget_kind: string; budget: number; starts_at: string; ends_at: string }
export type Policy = { max_per_promotion: number | null; max_per_day: number | null }
export type CapPassed = { cap: 'per_promotion' | 'per_day'; limit: number; would: number; day?: string }

export const daysOf = (startsAt: string, endsAt: string) => Math.max(1, Math.ceil((Date.parse(endsAt) - Date.parse(startsAt)) / DAY))

/* the most a promotion can spend: a daily budget every day it runs, a total budget once */
export const maxSpendOf = (p: Budgeted) => (p.budget_kind === 'daily' ? p.budget * daysOf(p.starts_at, p.ends_at) : p.budget)

/* what it adds to each day it runs, for the limit per day */
export const perDayOf = (p: Budgeted) => (p.budget_kind === 'daily' ? p.budget : Math.ceil(p.budget / daysOf(p.starts_at, p.ends_at)))

/* the UTC dates it runs on, first to last */
export function daysCovered(startsAt: string, endsAt: string): string[] {
  const out: string[] = []
  const last = new Date(endsAt).toISOString().slice(0, 10)
  for (let t = Date.parse(new Date(startsAt).toISOString().slice(0, 10) + 'T00:00:00Z'); out.length < 3660; t += DAY) {
    const day = new Date(t).toISOString().slice(0, 10)
    out.push(day)
    if (day >= last) break
  }
  return out
}

/* which limit it passes, if any: the most it can spend against the limit per promotion, then each day it runs against
   the limit per day together with what is already committed on that day (`committedOn`, without this promotion) */
export async function capPassed(p: Budgeted, policy: Policy, committedOn: (day: string) => Promise<number>): Promise<CapPassed | null> {
  const max = maxSpendOf(p)
  if (policy.max_per_promotion != null && max > policy.max_per_promotion) return { cap: 'per_promotion', limit: policy.max_per_promotion, would: max }
  if (policy.max_per_day != null) {
    const mine = perDayOf(p)
    for (const day of daysCovered(p.starts_at, p.ends_at)) {
      const would = (await committedOn(day)) + mine
      if (would > policy.max_per_day) return { cap: 'per_day', limit: policy.max_per_day, would, day }
    }
  }
  return null
}
