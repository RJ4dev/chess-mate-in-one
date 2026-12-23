export function createEngine(makeWorker, {timeoutMs = 15000} = {}) {
  let worker, ready = false, active;
  function dispose(error) {
    const request = active;
    active = undefined;
    ready = false;
    worker?.terminate();
    worker = undefined;
    if (request) {
      clearTimeout(request.timer);
      if (error) request.reject(error);
      else request.resolve(null);
    }
  }

  function search(fen, nodes = 20000, onProgress) {
    if (typeof fen !== 'string' || /[\r\n]/.test(fen) ||
        (nodes !== Infinity && (!Number.isSafeInteger(nodes) || nodes < 1))) {
      return Promise.reject(new TypeError('Expected a FEN and positive node budget'));
    }
    if (active) dispose();
    return new Promise((resolve, reject) => {
      const request = {resolve, reject, phase: 'ready'};
      active = request;
      request.timer = setTimeout(() => dispose(new Error('Stockfish deadline exceeded during ' + request.phase)), timeoutMs);
      function go() {
        request.phase = 'search';
        worker.postMessage('position fen ' + fen);
        worker.postMessage(nodes === Infinity ? 'go infinite' : 'go nodes ' + nodes);
      }
      try {
        if (ready) {
          worker.onmessage = onMessage;
          go();
          return;
        }
        worker = makeWorker();
        const current = worker;
        worker.onerror = () => {
          if (worker === current) dispose(new Error('Stockfish worker failed'));
        };
        worker.onmessage = onMessage;
        request.phase = 'uci';
        worker.postMessage('uci');
      } catch (error) {
        dispose(error);
      }
      function onMessage({data}) {
        if (active !== request) return;
        try {
          for (const line of String(data).split(/\r?\n/)) {
            if (line.startsWith('pilot-error ')) throw new Error(line.slice(12));
            if (line === 'uciok' && request.phase === 'uci') {
              worker.postMessage('setoption name Hash value 16');
              request.phase = 'ready';
              worker.postMessage('isready');
            } else if (line === 'readyok' && request.phase === 'ready') {
              ready = true;
              go();
            } else if (request.phase === 'search' && /^info depth [1-9]/.test(line)) {
              onProgress?.(line);
              if (active !== request) return;
            } else if (line.startsWith('bestmove ') && request.phase === 'search') {
              clearTimeout(request.timer);
              active = undefined;
              resolve(line.split(/\s+/)[1]);
              return;
            }
          }
        } catch (error) { dispose(error); }
      }
    });
  }
  return {search, cancel: () => dispose()};
}
