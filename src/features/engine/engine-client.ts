import { sleep } from '@/lib/utils';
import { effectiveThreads, isMultiThreadSupported } from './config';
import {
  EngineAbortError,
  EngineError,
  type DownloadProgress,
  type EngineEvaluation,
  type EngineInfo,
  type EngineSearchProgress,
  type EngineState,
  type EvaluateOptions,
  type UciLine,
} from './types';

const ENGINE_FILES = {
  single: 'engines/stockfish/stockfish-19-lite-single.js',
  multi: 'engines/stockfish/stockfish-19-lite.js',
} as const;

const BOOT_TIMEOUT_MS = 60_000;
const START_GATE_GRACE_MS = 10_000;

interface RawParsedInfo {
  line: UciLine;
  nodes: number | null;
  nps: number | null;
  timeMs: number | null;
}

/** Parse a single UCI `info` line. Returns null for non-PV / unrelated lines. */
export function parseUciInfo(raw: string): RawParsedInfo | null {
  const text = raw.trim();
  if (!text.startsWith('info ')) return null;
  if (/(^|\s)(string|currmove|currmovenumber)\s/.test(text)) return null;

  const tokens = text.split(/\s+/);
  let depth = 0;
  let seldepth: number | null = null;
  let multipv = 1;
  let scoreCp: number | null = null;
  let mate: number | null = null;
  let bound: 'lower' | 'upper' | null = null;
  let nodes: number | null = null;
  let nps: number | null = null;
  let timeMs: number | null = null;
  let pv: string[] = [];
  let hasScore = false;

  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i];
    switch (token) {
      case 'depth':
        depth = Number(tokens[i + 1]) || 0;
        i += 1;
        break;
      case 'seldepth':
        seldepth = Number(tokens[i + 1]) || null;
        i += 1;
        break;
      case 'multipv':
        multipv = Number(tokens[i + 1]) || 1;
        i += 1;
        break;
      case 'nodes':
        nodes = Number(tokens[i + 1]) || null;
        i += 1;
        break;
      case 'nps':
        nps = Number(tokens[i + 1]) || null;
        i += 1;
        break;
      case 'time':
        timeMs = Number(tokens[i + 1]);
        if (!Number.isFinite(timeMs)) timeMs = null;
        i += 1;
        break;
      case 'score': {
        const kind = tokens[i + 1];
        if (kind === 'cp') {
          scoreCp = Number(tokens[i + 2]);
          mate = null;
          hasScore = true;
          i += 2;
        } else if (kind === 'mate') {
          mate = Number(tokens[i + 2]);
          scoreCp = null;
          hasScore = true;
          i += 2;
        }
        const maybeBound = tokens[i + 1];
        if (maybeBound === 'lowerbound' || maybeBound === 'upperbound') {
          bound = maybeBound === 'lowerbound' ? 'lower' : 'upper';
          i += 1;
        }
        break;
      }
      case 'pv':
        pv = tokens.slice(i + 1).filter((move) => /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(move));
        i = tokens.length;
        break;
      default:
        break;
    }
  }

  if (pv.length === 0 && !hasScore) return null;

  return {
    line: {
      multipv: Math.max(1, multipv),
      depth,
      seldepth,
      scoreCp: scoreCp !== null && Number.isFinite(scoreCp) ? scoreCp : null,
      mate: mate !== null && Number.isFinite(mate) ? mate : null,
      bound,
      nodes,
      nps,
      timeMs,
      pv,
    },
    nodes,
    nps,
    timeMs,
  };
}

interface ActiveSearch {
  requestId: number;
  fen: string;
  turn: 'w' | 'b';
  options: EvaluateOptions;
  lines: Map<number, UciLine>;
  bestMove: string | null;
  depth: number;
  nodes: number;
  nps: number;
  timeMs: number;
  startedAt: number;
  aborted: boolean;
  settled: boolean;
  resolve: (evaluation: EngineEvaluation) => void;
  reject: (error: Error) => void;
  done: Promise<void>;
  resolveDone: () => void;
  watchdog: ReturnType<typeof setTimeout> | null;
}

function sideToMove(fen: string): 'w' | 'b' {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

export interface EngineClientOptions {
  /** Prefer the multi-threaded WASM engine when the page is cross-origin isolated. */
  preferMultithread?: boolean;
  /** Requested thread count for the multi-threaded build. */
  threads?: number;
  /** UCI hash size in MB. */
  hashMb?: number;
  /** Label used in error messages and logs. */
  label?: string;
}

/**
 * UCI client for a dedicated Stockfish WASM Web Worker.
 *
 * The Worker itself is the Emscripten-compiled Stockfish build: it loads its
 * WASM binary, initializes NNUE and speaks the UCI protocol. This class
 * serializes requests, tracks search progress and guarantees that a cancelled
 * search cannot leak results into the next one.
 */
export class EngineClient {
  private worker: Worker | null = null;
  private state: EngineState = 'idle';
  private info: EngineInfo | null = null;
  private initPromise: Promise<EngineInfo> | null = null;
  private lineWaiters = new Set<(line: string) => boolean>();
  private pendingWaits = new Set<{ reject: (error: Error) => void }>();
  private active: ActiveSearch | null = null;
  private startGate: Promise<void> = Promise.resolve();
  private latestRequestId = 0;
  private currentMultipv = 1;
  private currentSkill: number | null = null;
  private download: DownloadProgress | null = null;
  private options: Required<EngineClientOptions>;
  private onDownload?: (progress: DownloadProgress) => void;
  private onStateChange?: (state: EngineState) => void;

  constructor(options: EngineClientOptions = {}) {
    this.options = {
      preferMultithread: options.preferMultithread ?? true,
      threads: options.threads ?? 2,
      hashMb: options.hashMb ?? 32,
      label: options.label ?? 'engine',
    };
    this.onDownload = undefined;
  }

  getState(): EngineState {
    return this.state;
  }

  getInfo(): EngineInfo | null {
    return this.info;
  }

  getDownload(): DownloadProgress | null {
    return this.download;
  }

  setCallbacks(callbacks: { onDownload?: (progress: DownloadProgress) => void; onStateChange?: (state: EngineState) => void }) {
    this.onDownload = callbacks.onDownload;
    this.onStateChange = callbacks.onStateChange;
  }

  private setState(next: EngineState) {
    this.state = next;
    this.onStateChange?.(next);
  }

  /** Load the WASM engine, perform the UCI handshake and configure NNUE/hash options. */
  async init(): Promise<EngineInfo> {
    if (this.info && (this.state === 'ready' || this.state === 'searching' || this.state === 'loading')) return this.info;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit().finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private async doInit(): Promise<EngineInfo> {
    this.setState('loading');
    const effective = effectiveThreads({
      allowMultithread: this.options.preferMultithread,
      threads: this.options.threads,
    });
    const wantMulti = effective.multithread && isMultiThreadSupported();

    try {
      await this.boot(wantMulti, effective.threads, false);
    } catch (error) {
      if (!wantMulti) {
        this.fail(error instanceof Error ? error : new EngineError('Stockfish failed to initialize'));
        throw error;
      }
      // Multi-threaded WASM needs SharedArrayBuffer + cross-origin isolation.
      // If the environment claims support but the build still fails, fall back
      // to the single-threaded build automatically.
      this.teardownWorker();
      try {
        await this.boot(false, 1, true);
      } catch (fallbackError) {
        this.fail(fallbackError instanceof Error ? fallbackError : new EngineError('Stockfish failed to initialize'));
        throw fallbackError;
      }
    }

    if (!this.info) throw new EngineError('Stockfish did not report its identity');
    this.setState('ready');
    return this.info;
  }

  private async boot(multithread: boolean, threads: number, fallbackFromMultithread: boolean): Promise<void> {
    const base = import.meta.env.BASE_URL || '/';
    const file = multithread ? ENGINE_FILES.multi : ENGINE_FILES.single;
    const url = new URL(`${base}${file}`, window.location.origin).toString();

    this.download = null;
    let worker: Worker;
    try {
      worker = new Worker(url, { name: `knightscope-stockfish-${multithread ? 'multi' : 'single'}` });
    } catch (error) {
      throw new EngineError(
        `Could not start the Stockfish Web Worker (${multithread ? 'multi-threaded' : 'single-threaded'}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
    this.worker = worker;

    let engineName = 'Stockfish';
    let author = 'Stockfish developers';
    const optionNames = new Set<string>();

    const handleLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line) return;
      if (line.startsWith('id name ')) engineName = line.slice('id name '.length).trim();
      if (line.startsWith('id author ')) author = line.slice('id author '.length).trim();
      const optionMatch = /^option name (.+?) type /.exec(line);
      if (optionMatch?.[1]) optionNames.add(optionMatch[1]);
      for (const waiter of [...this.lineWaiters]) {
        if (waiter(line)) this.lineWaiters.delete(waiter);
      }
    };

    worker.onmessage = (event: MessageEvent) => {
      const data: unknown = event.data;
      if (typeof data === 'string') {
        this.handleEngineLine(data, handleLine);
        return;
      }
      if (data && typeof data === 'object' && 'percent' in data) {
        const progress = data as DownloadProgress;
        this.download = {
          percent: Number(progress.percent) || 0,
          loaded: Number(progress.loaded) || 0,
          total: Number(progress.total) || 0,
          speedText: progress.speedText,
          etaText: progress.etaText,
        };
        this.onDownload?.(this.download);
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      const message = event.message || 'The Stockfish Web Worker crashed';
      const detail = event.filename ? `${message} (${event.filename}:${event.lineno})` : message;
      this.handleWorkerFailure(new EngineError(detail));
    };

    worker.onmessageerror = () => {
      this.handleWorkerFailure(new EngineError('The Stockfish Web Worker returned an unreadable message'));
    };

    try {
      this.send('uci');
      await this.waitForLine((line) => line === 'uciok', BOOT_TIMEOUT_MS, 'Stockfish did not answer the UCI handshake in time');

      const setIfSupported = (name: string, value: string | number) => {
        if (optionNames.size === 0 || optionNames.has(name)) this.send(`setoption name ${name} value ${value}`);
      };

      setIfSupported('Hash', this.options.hashMb);
      if (multithread) setIfSupported('Threads', threads);
      setIfSupported('Skill Level', 20);
      setIfSupported('MultiPV', 1);
      this.currentMultipv = 1;
      this.currentSkill = optionNames.has('Skill Level') || optionNames.size === 0 ? 20 : null;

      this.send('isready');
      await this.waitForLine((line) => line === 'readyok', BOOT_TIMEOUT_MS, 'Stockfish did not become ready in time');

      this.info = {
        name: engineName,
        author,
        backend: multithread ? 'multi' : 'single',
        threads: multithread ? threads : 1,
        fallbackFromMultithread,
      };
    } catch (error) {
      this.teardownWorker();
      throw error;
    }
  }

  private waitForLine(predicate: (line: string) => boolean, timeoutMs: number, timeoutMessage: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const pending = {
        reject: (error: Error) => {
          cleanup();
          reject(error);
        },
      };
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.lineWaiters.delete(waiter);
        this.pendingWaits.delete(pending);
      };
      const waiter = (line: string) => {
        if (!predicate(line)) return false;
        cleanup();
        resolve(line);
        return true;
      };
      this.lineWaiters.add(waiter);
      this.pendingWaits.add(pending);
      timer = setTimeout(() => {
        cleanup();
        reject(new EngineError(timeoutMessage));
      }, timeoutMs);
    });
  }

  private handleWorkerFailure(error: Error) {
    for (const pending of [...this.pendingWaits]) pending.reject(error);
    if (this.active) {
      const active = this.active;
      this.active = null;
      if (!active.settled) {
        active.settled = true;
        active.aborted = true;
        if (active.watchdog) clearTimeout(active.watchdog);
        active.reject(error);
        active.resolveDone();
      }
    }
    this.fail(error);
  }

  private fail(error: Error) {
    this.setState('error');
    this.info = null;
    this.teardownWorker();
    console.error(`[KnightScope ${this.options.label}]`, error.message);
  }

  private teardownWorker() {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // The worker may already be gone.
      }
    }
    this.worker = null;
    for (const pending of [...this.pendingWaits]) pending.reject(new EngineError('Engine was restarted'));
    this.lineWaiters.clear();
    this.pendingWaits.clear();
  }

  private send(command: string) {
    if (!this.worker) throw new EngineError('Stockfish worker is not running');
    this.worker.postMessage(command);
  }

  private handleEngineLine(rawLine: string, extra?: (line: string) => void) {
    const line = rawLine.trim();
    if (!line) return;
    extra?.(line);

    const active = this.active;
    if (active) {
      if (line.startsWith('info ')) {
        const parsed = parseUciInfo(line);
        if (parsed) {
          const { line: pvLine, nodes, nps, timeMs } = parsed;
          const existing = active.lines.get(pvLine.multipv);
          if (
            !existing ||
            pvLine.depth > existing.depth ||
            (pvLine.depth === existing.depth && pvLine.pv.length > 0)
          ) {
            active.lines.set(pvLine.multipv, pvLine);
          }
          if (pvLine.depth > active.depth) active.depth = pvLine.depth;
          if (nodes !== null) active.nodes = nodes;
          if (nps !== null) active.nps = nps;
          if (timeMs !== null) active.timeMs = timeMs;
          if (!active.aborted) {
            active.options.onProgress?.(this.snapshot(active));
          }
        }
        return;
      }

      if (line.startsWith('bestmove')) {
        const match = /^bestmove\s+(\S+)/.exec(line);
        const rawMove = match?.[1] ?? '';
        active.bestMove = rawMove && rawMove !== '(none)' ? rawMove.toLowerCase() : null;
        if (active.watchdog) clearTimeout(active.watchdog);
        active.resolveDone();
        if (this.active === active) this.active = null;
        if (active.aborted || active.settled) {
          return;
        }
        active.settled = true;
        if (this.state === 'searching') this.setState('ready');
        const lines = [...active.lines.values()].sort((a, b) => a.multipv - b.multipv);
        const elapsed = active.timeMs || Date.now() - active.startedAt;
        const result: EngineEvaluation = {
          fen: active.fen,
          turn: active.turn,
          lines,
          bestMove: active.bestMove,
          depth: active.depth || lines[0]?.depth || 0,
          nodes: active.nodes || lines[0]?.nodes || 0,
          nps: active.nps || lines[0]?.nps || (elapsed > 0 ? Math.round((active.nodes || 0) / (elapsed / 1000)) : 0),
          timeMs: elapsed,
          completed: true,
          backend: this.info?.backend ?? 'single',
        };
        active.resolve(result);
        return;
      }
    }
  }

  private snapshot(active: ActiveSearch): EngineSearchProgress {
    return {
      fen: active.fen,
      lines: [...active.lines.values()].sort((a, b) => a.multipv - b.multipv),
      depth: active.depth,
      nodes: active.nodes,
      nps: active.nps,
      timeMs: active.timeMs || Date.now() - active.startedAt,
    };
  }

  private async applyOptions(options: EvaluateOptions) {
    const multipv = Math.min(5, Math.max(1, Math.round(options.multipv ?? 1)));
    if (multipv !== this.currentMultipv) {
      this.send(`setoption name MultiPV value ${multipv}`);
      this.currentMultipv = multipv;
    }
    if (options.skill !== undefined && this.currentSkill !== null) {
      const skill = Math.min(20, Math.max(0, Math.round(options.skill)));
      if (skill !== this.currentSkill) {
        this.send(`setoption name Skill Level value ${skill}`);
        this.currentSkill = skill;
      }
    }
  }

  /**
   * Analyze one FEN position. Concurrent calls supersede earlier ones: the
   * previous search is stopped and rejected with EngineAbortError.
   */
  async evaluate(fen: string, options: EvaluateOptions): Promise<EngineEvaluation> {
    await this.init();
    const requestId = ++this.latestRequestId;
    let release!: () => void;
    const previousGate = this.startGate;
    this.startGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    try {
      await Promise.race([
        previousGate,
        sleep(START_GATE_GRACE_MS).then(() => {
          throw new EngineError('Timed out waiting for the previous engine request');
        }),
      ]);
      if (requestId !== this.latestRequestId) throw new EngineAbortError('Superseded by a newer analysis request');
      if (options.signal?.aborted) throw new EngineAbortError();

      await this.abortActive();
      if (requestId !== this.latestRequestId) throw new EngineAbortError('Superseded by a newer analysis request');
      if (!this.worker || !this.info) throw new EngineError('Stockfish worker is not available');

      await this.applyOptions(options);

      const depth = Math.max(1, Math.round(options.depth));
      const movetime = options.movetimeMs !== undefined ? Math.max(10, Math.round(options.movetimeMs)) : undefined;

      return await new Promise<EngineEvaluation>((resolve, reject) => {
        let resolveDone!: () => void;
        const done = new Promise<void>((res) => {
          resolveDone = res;
        });
        const active: ActiveSearch = {
          requestId,
          fen,
          turn: sideToMove(fen),
          options,
          lines: new Map(),
          bestMove: null,
          depth: 0,
          nodes: 0,
          nps: 0,
          timeMs: 0,
          startedAt: Date.now(),
          aborted: false,
          settled: false,
          resolve,
          reject,
          done,
          resolveDone,
          watchdog: null,
        };
        this.active = active;
        this.setState('searching');

        const watchdogMs = (movetime ?? 45_000) + 20_000;
        active.watchdog = setTimeout(() => {
          if (this.active !== active || active.settled) return;
          active.aborted = true;
          active.settled = true;
          active.reject(new EngineError('Stockfish stopped responding and the engine was restarted'));
          active.resolveDone();
          this.active = null;
          this.teardownWorker();
          this.info = null;
          this.setState('idle');
        }, watchdogMs);

        const onAbort = () => {
          if (this.active === active && !active.settled) {
            this.latestRequestId += 1;
            void this.abortActive();
          }
        };
        options.signal?.addEventListener('abort', onAbort, { once: true });

        try {
          this.send(`position fen ${fen}`);
          const go = ['go', `depth ${depth}`, movetime ? `movetime ${movetime}` : ''].filter(Boolean).join(' ');
          this.send(go);
        } catch (error) {
          if (active.watchdog) clearTimeout(active.watchdog);
          active.settled = true;
          this.active = null;
          active.reject(error instanceof Error ? error : new EngineError('Failed to start search'));
          active.resolveDone();
        }
      });
    } finally {
      release();
    }
  }

  private async abortActive(): Promise<void> {
    const active = this.active;
    if (!active) return;
    this.active = null;
    active.aborted = true;
    if (!active.settled) {
      active.settled = true;
      active.reject(new EngineAbortError('Search cancelled'));
    }
    if (active.watchdog) clearTimeout(active.watchdog);
    try {
      if (this.worker) this.send('stop');
    } catch {
      // ignore: worker may have failed already
    }
    const settled = await Promise.race([active.done.then(() => true), sleep(2500).then(() => false)]);
    if (!settled && this.worker) {
      // The old worker could still emit a bestmove later; replace it so a stale
      // result can never be attributed to the next search.
      this.teardownWorker();
      this.info = null;
      this.setState('idle');
    }
  }

  /** Cancel the active search. In-flight and queued evaluations reject with EngineAbortError. */
  async cancel(): Promise<void> {
    this.latestRequestId += 1;
    await this.abortActive();
  }

  /** Terminate the worker and reset the client. The next init() starts a fresh engine. */
  async restart(): Promise<EngineInfo> {
    this.latestRequestId += 1;
    const active = this.active;
    this.active = null;
    if (active && !active.settled) {
      active.aborted = true;
      active.settled = true;
      active.reject(new EngineAbortError('Engine restarted'));
      active.resolveDone();
    }
    this.teardownWorker();
    this.info = null;
    this.setState('idle');
    return this.init();
  }

  /** Release the Worker and all WASM memory. */
  dispose(): void {
    this.latestRequestId += 1;
    const active = this.active;
    this.active = null;
    if (active && !active.settled) {
      active.aborted = true;
      active.settled = true;
      active.reject(new EngineAbortError('Engine disposed'));
      active.resolveDone();
    }
    this.teardownWorker();
    this.info = null;
    this.setState('terminated');
  }
}
