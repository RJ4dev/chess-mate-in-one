const files = 'abcdefgh';
const other = side => side === 'w' ? 'b' : 'w';
const direction = side => side === 'w' ? 1 : -1;
const goal = side => side === 'w' ? 8 : 1;
const key = (file, rank) => files[file] && rank >= 1 && rank <= 8 ? files[file] + rank : null;
const moveKey = ({from, to}) => from + to;

function initialPosition() {
 const pieces = {};
 for (const file of files) {
  pieces[file + '2'] = 'w';
  pieces[file + '7'] = 'b';
 }
 return {pieces, turn:'w', pass:null};
}

export function pawnMoves({pieces, turn, pass}, from) {
 const moves = [];
 const step = direction(turn);
 for (const square of from === undefined ? Object.keys(pieces).sort() : [from]) {
  if (pieces[square] !== turn) continue;
  const file = files.indexOf(square[0]), rank = Number(square[1]);
  const next = key(file, rank + step);
  const add = (to, capturedSquare, flags) => moves.push({
   from:square, to, piece:'p', color:turn, flags,
   ...(capturedSquare ? {captured:'p', capturedSquare} : {})
  });
  if (next && !pieces[next]) {
   add(next, null, 'n');
   const start = turn === 'w' ? 2 : 7;
   if (rank === start && !pieces[key(file, rank + 2 * step)])
    add(key(file, rank + 2 * step), null, 'b');
  }
  for (const offset of [-1, 1]) {
   const diagonal = key(file + offset, rank + step);
   if (!diagonal) continue;
   if (pieces[diagonal] === other(turn)) add(diagonal, diagonal, 'c');
   else if (!pieces[diagonal] && pass?.target === diagonal &&
     pass.pawn === key(file + offset, rank) && pieces[pass.pawn] === other(turn))
    add(diagonal, pass.pawn, 'e');
  }
 }
 return moves;
}

function advance(position, move) {
 const {from, to, capturedSquare, flags} = move;
 const {turn} = position, pieces = {...position.pieces};
 delete pieces[from];
 if (capturedSquare) delete pieces[capturedSquare];
 pieces[to] = turn;
 const pass = flags === 'b' ? {target:from[0] + (Number(from[1]) + direction(turn)), pawn:to} : null;
 return {pieces, turn:other(turn), pass};
}

function winner({pieces}) {
 for (const side of ['w', 'b']) {
  if (Object.entries(pieces).some(([square, color]) => color === side && Number(square[1]) === goal(side)))
   return {kind:'pawn-win', winner:side, reason:'rank'};
  if (!Object.values(pieces).includes(other(side)))
   return {kind:'pawn-win', winner:side, reason:'capture'};
 }
 return null;
}

export function pawnOutcome(position) {
 return winner(position) || (pawnMoves(position).length ? {kind:'playing'} : {kind:'draw'});
}

export function playPawn(position, value) {
 if (typeof value !== 'string' || winner(position)) return null;
 const move = pawnMoves(position, value.slice(0, 2)).find(m => moveKey(m) === value);
 return move ? advance(position, move) : null;
}

// Reconstruct the one-turn en passant right from the actual move history.
export function createPawnBattle(saved) {
 let position = initialPosition(), moves = [], restored = true;
 function move(value) {
  const next = playPawn(position, value);
  if (!next) return false;
  position = next;
  moves.push(value);
  return true;
 }
 if (saved !== undefined) {
  // 16 pawns with at most six forward steps each.
  restored = saved?.version === 1 && Array.isArray(saved.moves) &&
   saved.moves.length <= 96 && saved.moves.every(move);
  if (!restored) { position = initialPosition(); moves = []; }
 }
 return {
  restored, move, status:() => pawnOutcome(position), turn:() => position.turn,
  piece:square => position.pieces[square] ? {type:'p', color:position.pieces[square]} : undefined,
  legal:from => winner(position) ? [] : pawnMoves(position, from),
  snapshot:() => ({version:1, moves:[...moves]}),
  position:() => ({pieces:{...position.pieces}, turn:position.turn, pass:position.pass && {...position.pass}})
 };
}

export async function choosePawnMove(position, {
 isCancelled = () => false, yieldControl = () => new Promise(resolve => setTimeout(resolve, 0))
} = {}) {
 if (isCancelled() || winner(position)) return null;
 const {turn} = position;
 let best = null, bestScore = -Infinity;
 for (const move of pawnMoves(position)) {
  await yieldControl();
  if (isCancelled()) return null;
  const next = advance(position, move);
  if (winner(next)?.winner === turn) return moveKey(move);
  const exposed = pawnMoves(next).some(reply => winner(advance(next, reply))?.winner === next.turn);
  const progress = 7 - Math.abs(goal(turn) - Number(move.to[1]));
  const score = (exposed ? -100 : 0) + (move.captured ? 10 : 0) + progress;
  if (score > bestScore) { best = moveKey(move); bestScore = score; }
 }
 return best;
}
