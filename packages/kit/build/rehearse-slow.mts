/* `platformkit rehearse --slow`: the rehearsal (./rehearse.mts) with the backend on a failing connection */
import { rehearse } from './rehearse.mjs'

await rehearse({ slow: true })
