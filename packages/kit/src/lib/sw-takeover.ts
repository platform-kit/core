/* THE NAVIGATION A WAITING WORKER TAKES (openspec: caching; used by src/lib/sw-register.ts), apart from the browser so
   it can be tested: while a worker waits, a navigation activates it and then loads the address in full — `load` is
   location.assign. With none waiting the app draws the address as always. */
export type Waiting = { activate: () => Promise<void> }

export function makeTakeOver(o: { waiting: () => Waiting | null, load: (address: string) => void, timeout?: number }) {
  let going = false
  return (address: string) => {
    const w = o.waiting()
    if (!w || going) return going
    going = true
    let done = false
    const go = () => { if (!done) { done = true; o.load(address) } }
    w.activate().then(go, go)
    setTimeout(go, o.timeout ?? 3000)   /* a worker that never answers still never keeps the reader on the old page */
    return true
  }
}
