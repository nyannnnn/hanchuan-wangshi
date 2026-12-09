// Game loop (fixed timestep) and autosave scheduling. Browser hooks are injectable so both run in Node tests.

export interface LoopOptions {
  /** Called with a fixed dt in seconds, possibly several times per frame. */
  step: (dtSec: number) => void;
  /** Called once per frame after stepping (rendering hook). */
  render?: (alpha: number) => void;
  /** Fixed step length in ms. */
  stepMs?: number;
  /** Longest real gap to simulate in one frame, ms; anything beyond is dropped (offline logic handles long gaps). */
  maxFrameMs?: number;
  schedule?: (cb: (t: number) => void) => number;
  cancel?: (id: number) => void;
}

export interface Loop {
  start(): void;
  stop(): void;
  readonly running: boolean;
}

export function createLoop(opts: LoopOptions): Loop {
  const stepMs = opts.stepMs ?? 100;
  const maxFrameMs = opts.maxFrameMs ?? 1000;
  const schedule = opts.schedule ?? ((cb) => requestAnimationFrame(cb));
  const cancel = opts.cancel ?? ((id) => cancelAnimationFrame(id));
  let id = 0;
  let running = false;
  let last = 0;
  let acc = 0;

  const frame = (t: number) => {
    if (!running) return;
    acc += Math.min(Math.max(0, t - last), maxFrameMs);
    last = t;
    while (acc >= stepMs) {
      opts.step(stepMs / 1000);
      acc -= stepMs;
    }
    opts.render?.(acc / stepMs);
    id = schedule(frame);
  };

  return {
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      acc = 0;
      id = schedule(frame);
    },
    stop() {
      running = false;
      cancel(id);
    },
    get running() {
      return running;
    },
  };
}

export interface AutosaveOptions {
  save: () => void;
  intervalMs?: number;
  /** Document-like target for visibilitychange; pagehide goes to `windowTarget`. */
  documentTarget?: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
  windowTarget?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  setInterval?: (cb: () => void, ms: number) => number;
  clearInterval?: (id: number) => void;
}

/** Saves every 15 s and whenever the app is hidden or closed. Returns a disposer. */
export function startAutosave(opts: AutosaveOptions): () => void {
  const doc = opts.documentTarget ?? document;
  const win = opts.windowTarget ?? window;
  const setI = opts.setInterval ?? ((cb, ms) => window.setInterval(cb, ms));
  const clearI = opts.clearInterval ?? ((id) => window.clearInterval(id));
  const onHide = () => {
    if (doc.visibilityState === 'hidden') opts.save();
  };
  const timer = setI(opts.save, opts.intervalMs ?? 15000);
  doc.addEventListener('visibilitychange', onHide);
  win.addEventListener('pagehide', opts.save);
  return () => {
    clearI(timer);
    doc.removeEventListener('visibilitychange', onHide);
    win.removeEventListener('pagehide', opts.save);
  };
}
