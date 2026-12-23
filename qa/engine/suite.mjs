import {Chess, uci} from '../../dist/js/chess.js';
import {PUZZLES} from '../../dist/js/puzzles.js';

const values = {p: 100, n: 320, b: 330, r: 500, q: 900, k: 0};
const order = board => board.moves({verbose: true}).sort((a, b) => uci(a) < uci(b) ? -1 : 1);

function material(board, color) {
  return board.board().flat().reduce((sum, piece) =>
    sum + (piece ? (piece.color === color ? 1 : -1) * values[piece.type] : 0), 0);
}

function scores(board, moves) {
  const side = board.turn();
  return moves.map(move => {
    board.move(move);
    let worst = board.isCheckmate() ? 100000 : material(board, side);
    for (const reply of board.moves({verbose: true})) {
      board.move(reply);
      worst = Math.min(worst, board.isCheckmate() ? -100000 : material(board, side));
      board.undo();
    }
    board.undo();
    return worst;
  });
}

export function suite() {
  const buckets = Object.fromEntries(['mate', 'defense', 'recapture', 'exchange', 'gift', 'ending'].map(x => [x, []]));
  const seen = new Set(), families = new Set();
  function add(category, board, expected) {
    const fen = board.fen(), key = fen.split(' ').slice(0, 4).join(' ');
    const bucket = buckets[category];
    if (bucket.length === 10 || seen.has(key)) return;
    seen.add(key);
    bucket.push({id: category + '-' + (bucket.length + 1), fen, type: 'expected', expected});
  }
  for (const puzzle of PUZZLES) {
    if (families.has(puzzle.familyId)) continue;
    families.add(puzzle.familyId);
    add('mate', new Chess(puzzle.fen), puzzle.mateMovesUci);
    if (buckets.mate.length === 10) break;
  }

  let seed = 203621;
  const random = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
  for (let game = 0; game < 100 && Object.values(buckets).some(x => x.length < 10); game++) {
    const board = game % 2 ? new Chess('8/4k3/6p1/2p5/3P4/1P6/3K4/8 w - - 0 1') : new Chess();
    let previous;
    for (let ply = 0; ply < 100 && !board.isGameOver(); ply++) {
      const moves = order(board);
      const category = board.isCheck() ? 'defense' : board.board().flat().filter(Boolean).length <= 8 ? 'ending' :
        previous?.captured ? 'recapture' : moves.some(m => m.captured) ? 'exchange' : 'gift';
      if (buckets[category].length < 10 && moves.length > 1) {
        const grades = scores(board, moves), best = Math.max(...grades), worst = Math.min(...grades);
        if (best < 100000 && best - worst >= 100) {
          const expected = moves.filter((m,i) => grades[i] === best);
          if (category !== 'recapture' || expected.some(m => m.to === previous.to && m.captured)) {
            add(category, board, expected.map(uci));
          }
        }
      }
      const captures = moves.filter(m => m.captured);
      const pool = captures.length && random(3) !== 0 ? captures : moves;
      previous = pool[random(pool.length)];
      board.move(previous);
    }
  }
  const rows = Object.values(buckets).flat();
  if (rows.length !== 60) throw new Error('Expected 60 distinct positions: ' + JSON.stringify(Object.fromEntries(Object.entries(buckets).map(([k,v])=>[k,v.length]))));
  return rows;
}

export function openings() {
  const rows = new Map();
  const initial = new Chess();
  for (const [i, white] of order(initial).entries()) {
    const board = new Chess();
    board.move(white);
    board.move(order(board)[(i * 7 + 3) % board.moves().length]);
    rows.set(board.fen(), board.fen());
  }
  if (rows.size !== 20) throw new Error('Expected 20 openings');
  return [...rows.values()];
}
