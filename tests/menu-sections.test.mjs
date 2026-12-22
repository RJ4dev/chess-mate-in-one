import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

for (const path of ['dist/index.html', 'index.html']) {
 test(`${path} places full games and standalone exercises in separate sections`, () => {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const root = html.match(/<div id="mode-cards"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.deepEqual([...root.matchAll(/<strong>(.*?)<\/strong>/g)].map(m => m[1]), ['Учиться', 'Играть в шахматы', 'Мини-игры']);
  const cards = id => html.match(new RegExp(`<template id="${id}">([\\s\\S]*?)</template>`))?.[1];
  assert.match(cards('chess-cards'), /id="choose-local"[\s\S]*id="choose-computer"/);
  assert.match(cards('mini-game-cards'), /id="choose-mate"[\s\S]*data-mini-game="mini-check"[\s\S]*data-mini-game="mini-save"/);
 });
}
