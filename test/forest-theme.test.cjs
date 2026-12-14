'use strict';

/**
 * Forest camp theme map tests.
 *
 * forest.tmj is a brand-new camp layout on the office's 34x22 grid — NOT a
 * copy: only the ranger block, the kitchen block, the desk stamp and the
 * spawn-point NAMES carry over. This pins the contract the scene depends on:
 * every office spawn name still has a home, every spawn is walkable, desks
 * use the office monitor stamp (so DeskScreen overlays resolve), and the
 * forest tileset is appended last so no office gid shifts. Plain JSON reads —
 * no Electron, no Pixi.
 *
 * Run: node --test test/forest-theme.test.cjs
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const office = JSON.parse(fs.readFileSync(path.join(root, 'src/renderer/src/assets/maps/office.tmj'), 'utf8'));
const forest = JSON.parse(fs.readFileSync(path.join(root, 'src/renderer/src/assets/maps/forest.tmj'), 'utf8'));

const layers = (m) => Object.fromEntries(m.layers.map((l) => [l.name, l]));
const FOREST_FIRSTGID = 2449;

test('same grid, same layer contract', () => {
  assert.equal(forest.width, 34);
  assert.equal(forest.height, 22);
  assert.deepEqual(
    forest.layers.map((l) => l.name).sort(),
    office.layers.map((l) => l.name).sort()
  );
  for (const name of ['floor', 'walls', 'furniture-below', 'furniture-above', 'collision', 'spawn-points', 'zones']) {
    assert.ok(layers(forest)[name], `missing layer ${name}`);
  }
});

test('every office spawn name still has a home, all walkable', () => {
  const want = office.layers.find((l) => l.name === 'spawn-points').objects.map((o) => o.name).sort();
  const fl = layers(forest);
  const got = fl['spawn-points'].objects.map((o) => o.name).sort();
  assert.deepEqual(got, want);
  const coll = fl.collision.data;
  const W = forest.width;
  for (const o of fl['spawn-points'].objects) {
    const tx = Math.floor(o.x / 16);
    const ty = Math.floor(o.y / 16);
    assert.equal(coll[ty * W + tx], 0, `spawn ${o.name} blocked at ${tx},${ty}`);
  }
});

test('zones keep their names; boardroom covers the fire clearing', () => {
  const fl = layers(forest);
  const zones = Object.fromEntries(fl.zones.objects.map((o) => [o.name, o]));
  assert.ok(zones.boardroom, 'boardroom zone missing');
  assert.ok(zones.cafeteria, 'cafeteria zone missing');
  // fire ring at tiles (15..17, 3..5) must sit inside the boardroom rect
  const b = zones.boardroom;
  assert.ok(b.x <= 15 * 16 && (b.x + b.width) >= 18 * 16);
  assert.ok(b.y <= 3 * 16 && (b.y + b.height) >= 6 * 16);
});

test('forest tileset appended last; floor/walls use forest gids', () => {
  const sets = forest.tilesets;
  const last = sets[sets.length - 1];
  assert.equal(last.firstgid, FOREST_FIRSTGID);
  assert.equal(last.columns, 8);
  assert.equal(last.tilecount, 16);
  const fl = layers(forest);
  for (const g of fl.floor.data) {
    assert.ok(g === 0 || g >= FOREST_FIRSTGID, `floor gid ${g} is not forest`);
  }
  let preserved = 0;
  for (const g of fl.walls.data) {
    if (g !== 0 && g < FOREST_FIRSTGID) preserved++;
  }
  // The notice-board decor lives in the furniture layers; walls are forest-only.
  // (Non-forest wall tiles with collision would be invisible walls.)
  assert.equal(preserved, 0);
});

test('fifteen office monitor stamps survive the move (CEO desk is its own block)', () => {
  const fl = layers(forest);
  const fb = fl['furniture-below'].data;
  const fa = fl['furniture-above'].data;
  const W = forest.width;
  let desks = 0;
  for (let y = 0; y < forest.height - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const i = y * W + x;
      if (fa[i] === 365 && fa[i + 1] === 366 && fa[i + W] === 381 && fa[i + W + 1] === 382) desks++;
    }
  }
  assert.equal(desks, 15);
});
