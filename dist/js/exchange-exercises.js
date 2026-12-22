import {Chess} from './chess.js';

export const EXCHANGE_LESSONS = [
 {id:'piece-protection',title:'Кто прикрывает фигуру?',summary:'Защищённую фигуру есть кому отбить. Перед взятием посмотри, кто может взять в ответ.'},
 {id:'reply-capture',title:'Возьми в ответ',summary:'Ответное взятие происходит там, где только что взяли твою фигуру.'},
 {id:'simple-exchange',title:'Простой размен',summary:'При размене обе стороны теряют по фигуре. Сравни, что сняли с доски.'}
];

const common = (id, skillId, fen, text) => ({
 id, skillId, familyId:skillId, positionKind:'legalChess', syncGroup:'exchange-v1', fen, ...text
});

function protection(id, fen, candidates, protectedPiece, subject, explanation) {
 const taskTitle = protectedPiece ? 'Найди защищённую фигуру' : 'Найди фигуру без защиты';
 return {...common(id,'piece-protection',fen,{
  taskTitle, prompt:taskTitle+' среди двух отмеченных '+subject+'.',
  introduction:'Посмотрим, какая отмеченная фигура прикрыта своей фигурой.',
  hint:'Представь, что чужая фигура взяла одну из отмеченных. Может ли кто-то из своих взять её в ответ?',
  explanation
 }),goal:'identifyProtection',candidates,protectedPiece};
}

function replyCapture(id, previousFen, last, explanation) {
 const chess = new Chess(previousFen);
 const previousMove = chess.move({from:last.slice(0,2),to:last.slice(2,4)});
 return {...common(id,'reply-capture',chess.fen(),{
  taskTitle:'Возьми в ответ',
  introduction:'Посмотри на выделенный ход соперника. Он только что взял нашу фигуру. Теперь возьмём в ответ.',
  prompt:'Возьми фигуру, которая только что взяла твою. Её ход выделен.',
  hint:'Посмотри, где остановилась чужая фигура. Кто из твоих может её взять?',
  explanation
 }),goal:'replyCapture',previousFen,previousMove};
}

function exchange(id, fen, moves, prompt, explanation) {
 return {...common(id,'simple-exchange',fen,{
  taskTitle:'Сделай размен',
  introduction:'Возьмём чужую ладью. Соперник может взять нашу в ответ. Посмотрим, что останется.',
  prompt, hint:'Найди чужую фигуру. Представь, кто может взять твою фигуру на той же клетке.',
  explanation
 }),goal:'simpleExchange',moves};
}

export const EXCHANGE_EXERCISES = [
 protection('protection-rook-w','4k3/8/8/8/5R2/1R6/P1P5/4K3 w - - 0 1',
  ['b3','f4'],true,'ладей','Ладью на b3 прикрывают белые пешки. У ладьи на f4 такой защиты нет.'),
 protection('protection-knight-b','4k3/5p2/1n4n1/8/8/8/8/4K3 b - - 0 1',
  ['b6','g6'],true,'коней','Чёрная пешка с f7 прикрывает коня на g6.'),
 protection('protection-bishop-w','4k3/8/8/8/2B1B3/1P6/8/4K3 w - - 0 1',
  ['c4','e4'],false,'слонов','На e4 слона никто не прикрывает. Слона на c4 прикрывает другая фигура.'),
 protection('protection-rook-b','4k3/8/1r3p2/6r1/8/8/8/4K3 b - - 0 1',
  ['b6','g5'],false,'ладей','У ладьи на b6 нет защиты. Пешка прикрывает другую ладью.'),
 replyCapture('reply-pawn-w','4k3/8/8/2p5/3P4/2P5/8/4K3 b - - 0 1',
  'c5d4','Чёрная пешка взяла на d4. Белая пешка взяла её в ответ на той же клетке.'),
 replyCapture('reply-pawn-b','4k3/8/6p1/5p2/4P3/8/8/4K3 w - - 0 1',
  'e4f5','Белая пешка взяла на f5. Чёрная пешка взяла её в ответ.'),
 replyCapture('reply-rook-w','4k3/8/8/8/r3N3/8/4R3/4K3 b - - 0 1',
  'a4e4','Чёрная ладья взяла коня. Белая ладья взяла её в ответ.'),
 replyCapture('reply-rook-b','4k3/4r3/8/4n2R/8/8/8/4K3 w - - 0 1',
  'h5e5','Белая ладья взяла коня. Чёрная ладья взяла её в ответ.'),
 exchange('exchange-rook-w','4k3/8/3r4/8/R2r4/8/8/4K3 w - - 0 1',
  ['a4d4','d6d4'],'Возьми чёрную ладью так, чтобы другая чёрная ладья могла взять в ответ.','Ладья за ладью. С доски ушло по одной ладье каждого цвета.'),
 exchange('exchange-knight-b','4k3/8/5n2/8/4N3/3P4/8/4K3 b - - 0 1',
  ['f6e4','d3e4'],'Разменяй своего коня на белого коня. Белые могут взять в ответ.','Конь за коня. Белая пешка осталась на клетке размена.'),
 exchange('exchange-bishop-w','6k1/8/3p4/4b3/8/8/1B6/4K3 w - - 0 1',
  ['b2e5','d6e5'],'Разменяй своего слона на чёрного слона. Чёрные могут взять в ответ.','Слон за слона. Чёрная пешка взяла в ответ на той же клетке.'),
 exchange('exchange-rook-b','k7/8/8/8/4R2r/8/4R3/6K1 b - - 0 1',
  ['h4e4','e2e4'],'Найди размен двух ладей.','Ладья за ладью. Белые ответили взятием на той же клетке.')
];
