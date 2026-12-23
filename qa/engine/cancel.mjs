export async function verifyCancellation(engine, fen, legalMoves) {
  let progress, started, settlementStart;
  const pending = engine.search(fen, Infinity, line => {
    progress = line;
    settlementStart = performance.now();
    engine.cancel();
  });
  started = performance.now();
  const cancelled = await pending;
  const cancelSettlementMs = performance.now() - settlementStart;
  if (!progress || cancelled !== null) {
    throw new Error('Expected cancellation after real search progress, before bestmove');
  }
  const restart = await engine.search(fen);
  if (!legalMoves.includes(restart)) throw new Error('Illegal reply after restarting cancelled worker');
  return {progress, cancelled, cancelSettlementMs, totalWithRestartMs: performance.now() - started, restart};
}
