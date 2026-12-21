import { spawn, type ChildProcess } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';

/**
 * Drives the raw Stockfish WASM workers in the real browser (served by the
 * production Cloudflare Worker preview) and checks the UCI handshake, NNUE
 * search, MultiPV output, mate detection and cancellation.
 */
test.describe('Stockfish WASM workers', () => {
  test('single-threaded worker: handshake, MultiPV, mate detection and cancellation', async ({ page }) => {
    await page.goto('/');
    test.setTimeout(120_000);

    const result = await page.evaluate(async () => {
      const worker = new Worker('/engines/stockfish/stockfish-19-lite-single.js');
      type Waiter = (line: string) => void;
      const waiters = new Set<Waiter>();
      const errors: string[] = [];

      const handleLine = (line: string) => {
        for (const waiter of [...waiters]) waiter(line);
      };

      worker.onmessage = (event: MessageEvent) => {
        if (typeof event.data !== 'string') return;
        const line = event.data.trim();
        if (line) handleLine(line);
      };
      worker.onerror = (event) => {
        errors.push(event.message || 'worker error');
        for (const waiter of [...waiters]) waiter(`__ERROR__ ${event.message || 'worker error'}`);
      };

      const waitFor = (predicate: (line: string) => boolean, timeoutMs = 40_000) =>
        new Promise<string>((resolve, reject) => {
          const timer = setTimeout(() => {
            waiters.delete(waiter);
            reject(new Error('Timed out waiting for Stockfish output'));
          }, timeoutMs);
          const waiter: Waiter = (line) => {
            if (line.startsWith('__ERROR__')) {
              clearTimeout(timer);
              waiters.delete(waiter);
              reject(new Error(line));
              return;
            }
            if (!predicate(line)) return;
            clearTimeout(timer);
            waiters.delete(waiter);
            resolve(line);
          };
          waiters.add(waiter);
        });

      const runSearch = async (timeoutMs = 40_000) => {
        const lines: string[] = [];
        const best = await new Promise<string>((resolve, reject) => {
          const timer = setTimeout(() => {
            waiters.delete(waiter);
            reject(new Error('Search timed out'));
          }, timeoutMs);
          const waiter: Waiter = (line) => {
            if (line.startsWith('__ERROR__')) {
              clearTimeout(timer);
              waiters.delete(waiter);
              reject(new Error(line));
              return;
            }
            if (line !== 'uciok' && line !== 'readyok') lines.push(line);
            if (!line.startsWith('bestmove')) return;
            clearTimeout(timer);
            waiters.delete(waiter);
            resolve(line);
          };
          waiters.add(waiter);
        });
        return { lines, best };
      };

      // UCI handshake and NNUE readiness.
      const uciDone = waitFor((line) => line === 'uciok');
      worker.postMessage('uci');
      await uciDone;
      const readyDone = waitFor((line) => line === 'readyok');
      worker.postMessage('isready');
      await readyDone;

      // MultiPV search from the starting position.
      worker.postMessage('setoption name MultiPV value 3');
      worker.postMessage('position startpos');
      const startSearchPromise = runSearch();
      worker.postMessage('go depth 8');
      const startSearch = await startSearchPromise;

      // Checkmate position: engine must report mate 0 and no best move.
      worker.postMessage('setoption name MultiPV value 1');
      worker.postMessage('position fen rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
      const mateSearchPromise = runSearch(20_000);
      worker.postMessage('go depth 4');
      const mateSearch = await mateSearchPromise;

      // Long search cancelled with `stop`.
      worker.postMessage('position startpos');
      const cancelSearchPromise = runSearch(20_000);
      worker.postMessage('go infinite');
      await new Promise((resolve) => setTimeout(resolve, 180));
      const stopStart = performance.now();
      worker.postMessage('stop');
      const cancelSearch = await cancelSearchPromise;
      const stopElapsedMs = performance.now() - stopStart;

      worker.terminate();
      return {
        errors,
        startBest: startSearch.best,
        startInfos: startSearch.lines.filter((line) => line.startsWith('info ') && line.includes(' pv ')),
        mateInfos: mateSearch.lines.filter((line) => line.startsWith('info ') && line.includes(' score ')),
        mateBest: mateSearch.best,
        cancelBest: cancelSearch.best,
        stopElapsedMs,
      };
    });

    expect(result.errors).toEqual([]);
    expect(result.startBest).toMatch(/^bestmove [a-h][1-8][a-h][1-8]/);
    const multipvValues = new Set(
      result.startInfos
        .map((line) => /multipv (\d+)/.exec(line)?.[1])
        .filter((value): value is string => Boolean(value)),
    );
    expect(multipvValues.has('1')).toBe(true);
    expect(multipvValues.has('2')).toBe(true);
    expect(multipvValues.has('3')).toBe(true);
    const depths = result.startInfos.map((line) => Number(/ depth (\d+)/.exec(line)?.[1] ?? 0));
    expect(Math.max(...depths)).toBeGreaterThanOrEqual(8);
    expect(result.startInfos.some((line) => /score (cp|mate) -?\d+/.test(line))).toBe(true);

    expect(result.mateInfos.some((line) => /score mate 0/.test(line))).toBe(true);
    expect(result.mateBest).toBe('bestmove (none)');

    expect(result.cancelBest).toMatch(/^bestmove /);
    expect(result.stopElapsedMs).toBeLessThan(4_000);
  });

  test('multi-threaded worker loads under cross-origin isolation and uses multiple threads + MultiPV', async ({ page }) => {
    await page.goto('/');
    const isolation = await page.evaluate(() => ({
      crossOriginIsolated: window.crossOriginIsolated,
      sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    }));
    expect(isolation.crossOriginIsolated).toBe(true);
    expect(isolation.sharedArrayBuffer).toBe(true);

    const result = await page.evaluate(async () => {
      const worker = new Worker('/engines/stockfish/stockfish-19-lite.js');
      const waiters = new Set<(line: string) => void>();
      worker.onmessage = (event: MessageEvent) => {
        if (typeof event.data !== 'string') return;
        const line = event.data.trim();
        if (line) for (const waiter of [...waiters]) waiter(line);
      };
      const uciLines: string[] = [];
      const optionCollector = (line: string) => {
        if (line.startsWith('option name ') || line.startsWith('id ')) uciLines.push(line);
      };
      waiters.add(optionCollector);
      const waitFor = (predicate: (line: string) => boolean, timeoutMs = 40_000) =>
        new Promise<string>((resolve, reject) => {
          const timer = setTimeout(() => {
            waiters.delete(waiter);
            reject(new Error('Timed out waiting for Stockfish output'));
          }, timeoutMs);
          const waiter = (line: string) => {
            if (!predicate(line)) return;
            clearTimeout(timer);
            waiters.delete(waiter);
            resolve(line);
          };
          waiters.add(waiter);
        });

      const uciDone = waitFor((line) => line === 'uciok');
      worker.postMessage('uci');
      await uciDone;
      waiters.delete(optionCollector);
      const threadsOption = uciLines.find((line) => line.startsWith('option name Threads ')) ?? '';
      worker.postMessage('setoption name Threads value 2');
      worker.postMessage('setoption name MultiPV value 2');
      const readyDone = waitFor((line) => line === 'readyok');
      worker.postMessage('isready');
      await readyDone;

      const infos: string[] = [];
      const bestPromise = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Multi-thread search timed out')), 40_000);
        const waiter = (line: string) => {
          if (line.startsWith('info ') && line.includes(' pv ')) infos.push(line);
          if (!line.startsWith('bestmove')) return;
          clearTimeout(timer);
          waiters.delete(waiter);
          resolve(line);
        };
        waiters.add(waiter);
      });
      worker.postMessage('position startpos moves e2e4 e7e5 g1f3');
      worker.postMessage('go depth 11 movetime 2500');
      const best = await bestPromise;
      worker.terminate();
      return { threadsOption, best, infos };
    });

    const maxThreads = Number(/ max (\d+)/.exec(result.threadsOption)?.[1] ?? 0);
    expect(maxThreads).toBeGreaterThan(1);
    expect(result.best).toMatch(/^bestmove [a-h][1-8][a-h][1-8]/);
    const multipv = new Set(result.infos.map((line) => /multipv (\d+)/.exec(line)?.[1]).filter(Boolean));
    expect(multipv.has('1')).toBe(true);
    expect(multipv.has('2')).toBe(true);
    const depths = result.infos.map((line) => Number(/ depth (\d+)/.exec(line)?.[1] ?? 0));
    expect(Math.max(...depths)).toBeGreaterThanOrEqual(8);
  });
});

test.describe('single-threaded fallback without cross-origin isolation', () => {
  let server: ChildProcess | null = null;

  test.afterAll(async () => {
    server?.kill();
  });

  test('automatically uses the single-threaded WASM build when the page is not cross-origin isolated', async ({ browser }) => {
    test.setTimeout(120_000);
    const port = 4191;
    server = spawn(process.execPath, ['tests/e2e/static-server.mjs', 'dist/client', String(port)], { stdio: 'ignore' });
    // Wait for the tiny static server to accept connections.
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/`);
        if (response.ok) {
          ready = true;
          break;
        }
      } catch {
        // not listening yet
      }
      await delay(150);
    }
    expect(ready).toBe(true);

    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto(`http://127.0.0.1:${port}/analyze?mode=fen`);
    expect(await page.evaluate(() => ({ coi: window.crossOriginIsolated, sab: typeof SharedArrayBuffer }))).toEqual({ coi: false, sab: 'undefined' });

    const panel = page.locator('section[aria-label="Engine analysis panel"]');
    await expect(panel).toContainText('Live board analysis · depth', { timeout: 60_000 });
    await expect(panel.locator('ol > li').first()).toBeVisible();
    expect(requests.some((url) => url.endsWith('/engines/stockfish/stockfish-19-lite-single.js'))).toBe(true);
    expect(requests.some((url) => url.endsWith('/engines/stockfish/stockfish-19-lite.js'))).toBe(false);
    await context.close();
  });
});
