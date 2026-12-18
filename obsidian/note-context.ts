// Sends the open note's path once it has stayed open for the delay, while a chat is open and idle. Timers are injected so a test
// can fire them by hand.

type Timers = { set: (f: () => void, ms: number) => unknown; clear: (h: unknown) => void }

const realTimers: Timers = {
  set: (f, ms) => setTimeout(f, ms),
  clear: h => clearTimeout(h as ReturnType<typeof setTimeout>),
}

export class NoteTimer {
  private delayMs: number
  private readonly send: (path: string) => void
  private readonly timers: Timers
  private timer: unknown = undefined
  private openPath: string | undefined = undefined
  private lastSent: string | undefined = undefined
  private ready = false
  private pending: string | undefined = undefined

  constructor(delayMs: number, send: (path: string) => void, timers: Timers = realTimers) {
    this.delayMs = delayMs
    this.send = send
    this.timers = timers
  }

  setDelay(ms: number): void {
    this.delayMs = ms
    this.cancel()
    this.pending = undefined
    this.schedule()
  }

  opened(path: string | undefined): void {
    if (path === this.openPath) {
      // Same note reported again: keep a running timer or a deferred send.
      if (this.timer === undefined && this.pending === undefined) this.schedule()
      return
    }
    this.cancel()
    this.pending = undefined
    if (path !== undefined) this.lastSent = undefined
    this.openPath = path
    this.schedule()
  }

  asked(path: string): void {
    this.lastSent = path
    if (this.pending === path) this.pending = undefined
    if (this.openPath === path) this.cancel()
  }

  setReady(ready: boolean): void {
    this.ready = ready
    if (ready && this.pending !== undefined) {
      const path = this.pending
      this.pending = undefined
      this.send(path)
      this.lastSent = path
    }
  }

  dispose(): void {
    this.cancel()
    this.pending = undefined
  }

  private cancel(): void {
    if (this.timer !== undefined) {
      this.timers.clear(this.timer)
      this.timer = undefined
    }
  }

  private schedule(): void {
    const path = this.openPath
    if (path === undefined || path === this.lastSent || this.delayMs <= 0) return
    this.timer = this.timers.set(() => {
      this.timer = undefined
      if (this.openPath !== path || path === this.lastSent) return
      if (this.ready) {
        this.send(path)
        this.lastSent = path
      } else {
        this.pending = path
      }
    }, this.delayMs)
  }
}
