/*
 * THE CATALOG ALONE, the row over the file as compiled.ts reads it, for a function that needs nothing else
 * compiled: importing compiled.ts ships the forms, the funnels and the email designs too (openspec:
 * function-upload-budget).
 */
import catalogFile from './catalog.json' with { type: 'json' }
import { live } from './compiled-rows.ts'
export { onRefresh, fresh } from './compiled-rows.ts'

export const catalog = <T>(): T => ((live.catalog ?? catalogFile ?? {}) as T)
