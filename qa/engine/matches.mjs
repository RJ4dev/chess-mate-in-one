import {Chess, uci} from '../../dist/js/chess.js';
import {chooseComputerMove} from '../../dist/js/computer.js';
import {openEngine} from './bench.mjs';

export async function matchPairs(openings) {
  const results = [];
  for (const fen of openings) for (const liteColor of ['w', 'b']) {
    const chess = new Chess(fen);
    const engine = openEngine({});
    const moves = [];
    try {
      for (let ply = 0; ply < 40 && !chess.isGameOver(); ply++) {
        const position = chess.fen();
        const move = chess.turn() === liteColor ? await engine.search(position) :
          await chooseComputerMove(position, {level: 'master', seed: 0});
        const legal = chess.moves({verbose: true}).find(candidate => uci(candidate) === move);
        if (!legal) throw new Error('Illegal match move: ' + move + ' at ' + position);
        chess.move(legal);
        moves.push(move);
      }
      const result = {fen, liteColor, moves, finalFen: chess.fen(),
        outcome: chess.isCheckmate() ? (chess.turn() === liteColor ? 'master' : 'lite') :
          chess.isDraw() ? 'draw' : 'ply-cap'};
      results.push(result);
      await globalThis.checkpoint?.('game', result);
    } finally {
      engine.cancel();
    }
  }
  return results;
}
