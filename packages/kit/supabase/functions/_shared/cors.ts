/*
 * THE CORS HEADERS, ONCE (openspec: maintenance-mode). Every answer a browser must be able to read carries them: a
 * function's own (lib.ts `json`), the two-step refusal and the pause (serve.ts). Imports nothing, so serve.ts stays small.
 */
export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-support-token, x-form-anon, x-form-origin',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
