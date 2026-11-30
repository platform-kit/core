/*
 * EVERY FUNCTION STARTS HERE (openspec: two-factor-auth). `serve(handler)` is Deno.serve with one thing round it: the
 * request's own context — which function this is, and what the caller check found about the person calling — so the
 * two places that decide what a caller may do (getUser in lib.ts, rolesOf in roles.ts) read the same answer for the
 * same request, and a function cannot forget to ask. A request refused for want of two-step sign-in leaves here as
 * one answer, 403 `two_factor_required`, whichever function it reached.
 *
 * Small on purpose: three functions import nothing else of the shared code, and this must not bring a client with it.
 * `build/serve-everywhere.test.mts` refuses a function that calls Deno.serve itself.
 */
import { AsyncLocalStorage } from 'node:async_hooks'

export type RequestContext = {
  fn: string
  /* people whose staff roles wait for the second step on this request (a requirement covering them reaches the admin) */
  staffHeld: Set<string>
}
const store = new AsyncLocalStorage<RequestContext>()
export const requestContext = (): RequestContext | undefined => store.getStore()

export class TwoFactorRequired extends Error {
  constructor() { super('Two-step sign-in is required for this.') }
}

/* the function a request reached: /functions/v1/<name>/… through the platform's gateway, /<name>/… inside the runtime */
export function functionName(req: Request): string {
  const parts = new URL(req.url).pathname.split('/').filter(Boolean)
  const v1 = parts.indexOf('v1')
  return (v1 > 0 && parts[v1 - 1] === 'functions' ? parts[v1 + 1] : parts[0]) || ''
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-support-token, x-form-anon, x-form-origin',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function serve(handler: (req: any, info?: any) => Response | Promise<Response>) {
  return Deno.serve((req: Request, info: unknown) => store.run({ fn: functionName(req), staffHeld: new Set() }, async () => {
    try { return await handler(req, info) }
    catch (e) {
      if (e instanceof TwoFactorRequired) {
        return new Response(JSON.stringify({ error: e.message, code: 'two_factor_required' }), { status: 403, headers: { ...CORS, 'Content-Type': 'application/json' } })
      }
      throw e
    }
  }))
}
