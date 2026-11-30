/*
 * THE CONSENT RULES, as plain functions (openspec: tracking-consent): which region a visitor is in, whether they are asked
 * before an advertising tag loads, and the one answer every tag and every server-side send reads. No Vue, no storage —
 * lib/consent.ts holds the state; this decides.
 *
 *   regionOf({ country, timeZone })  'opt-in' (asked first) or 'opt-out' (offered a way out)
 *   asks(mode, region)               whether the banner is the way in
 *   answerOf({ mode, region, choice, gpc })   yes or no
 *
 * The region is the host's country where it sends one, else the browser's time zone. The opt-in region is the European
 * Economic Area, the United Kingdom and Switzerland. A visitor whose region cannot be told is asked. A browser sending
 * Global Privacy Control has opted out, wherever it is. A site may ask everybody (`tracking.consent: 'opt-in'`).
 */
export type Region = 'opt-in' | 'opt-out'
export type Mode = 'by-region' | 'opt-in'
export type Choice = 'yes' | 'no' | null

/* the EEA, the UK and Switzerland */
export const OPT_IN_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH',
])
/* Europe/* zones outside it: Russia, Belarus and Türkiye. Every other European zone is asked, which errs the safe way */
const EUROPE_OUTSIDE = new Set([
  'Europe/Istanbul', 'Europe/Moscow', 'Europe/Minsk', 'Europe/Kaliningrad', 'Europe/Samara', 'Europe/Volgograd', 'Europe/Saratov',
  'Europe/Ulyanovsk', 'Europe/Astrakhan', 'Europe/Kirov', 'Europe/Simferopol',
])
/* the Atlantic islands that are Spain, Portugal, Iceland and Denmark, and Norway's Svalbard */
const OPT_IN_ZONES = new Set(['Atlantic/Reykjavik', 'Atlantic/Canary', 'Atlantic/Madeira', 'Atlantic/Azores', 'Atlantic/Faroe', 'Atlantic/Faeroe', 'Arctic/Longyearbyen'])

export function regionOf({ country, timeZone }: { country?: string | null; timeZone?: string | null }): Region {
  const c = String(country ?? '').trim().toUpperCase()
  if (/^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1') return OPT_IN_COUNTRIES.has(c) ? 'opt-in' : 'opt-out'
  const tz = String(timeZone ?? '').trim()
  if (!tz.includes('/')) return 'opt-in'   /* cannot be told: asked */
  if (OPT_IN_ZONES.has(tz)) return 'opt-in'
  if (tz.startsWith('Europe/')) return EUROPE_OUTSIDE.has(tz) ? 'opt-out' : 'opt-in'
  return 'opt-out'
}

export const asks = (mode: Mode, region: Region) => mode === 'opt-in' || region === 'opt-in'

/* yes only when the person accepted, or is somewhere they are not asked first and has not opted out and sends no signal */
export function answerOf({ mode, region, choice, gpc }: { mode: Mode; region: Region; choice: Choice; gpc: boolean }): boolean {
  if (gpc) return false
  if (choice === 'yes') return true
  if (choice === 'no') return false
  return !asks(mode, region)
}

/* how the answer came about, as the server keeps it */
export function howOf({ choice, how, gpc }: { choice: Choice; how?: string | null; gpc: boolean }): 'banner' | 'link' | 'gpc' | 'region' {
  if (gpc) return 'gpc'
  if (choice && (how === 'banner' || how === 'link')) return how
  return 'region'
}

/* Meta's click id as its _fbc cookie writes it: fb.1.<ms>.<fbclid> */
export const fbcOf = (fbclid: string, at = Date.now()) => /^[A-Za-z0-9_.-]{1,500}$/.test(fbclid) ? `fb.1.${at}.${fbclid}` : null
