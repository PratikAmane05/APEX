'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const {
  diffTransitions,
  snapshotStatuses,
  planFlow,
  buildCardDispatch,
  spawnWindow,
  pendingCardsFor,
  hasOpenHumanAsk
} = loadTs('src/shared/taskFlow.ts');

const card = (id, extra = {}) => ({ id, title: id, status: 'todo', dependsOn: [], ...extra });
const ctx = (live = {}, maySpawn = true) => ({
  resolveLive: (name) => live[name] ?? null,
  maySpawn
});

test('diffTransitions reports only cards whose status changed', () => {
  const prev = snapshotStatuses([card('a', { status: 'doing' }), card('b')]);
  const next = [card('a', { status: 'done' }), card('b'), card('c')];
  assert.deepEqual(diffTransitions(prev, next), [
    { id: 'a', from: 'doing', to: 'done' },
    { id: 'c', from: null, to: 'todo' }
  ]);
});

test('a chained card is dispatched to its live assignee once its deps are done', () => {
  const tasks = [
    card('build', { status: 'done' }),
    card('test', { dependsOn: ['build'], assignee: 'Cole' })
  ];
  assert.deepEqual(planFlow(tasks, ctx({ Cole: 'cole-1' })), [
    { kind: 'dispatch', id: 'test', agentId: 'cole-1' }
  ]);
});

test('a chained card waits while any dependency is open', () => {
  const tasks = [
    card('build', { status: 'doing' }),
    card('test', { dependsOn: ['build'], assignee: 'Cole' })
  ];
  assert.deepEqual(planFlow(tasks, ctx({ Cole: 'cole-1' })), []);
});

test('a root card is only auto-dispatched with explicit consent', () => {
  const silent = [card('root', { assignee: 'Alex' })];
  assert.deepEqual(planFlow(silent, ctx({ Alex: 'alex-1' })), []);
  const consented = [card('root', { assignee: 'Alex', autoDispatch: true })];
  assert.deepEqual(planFlow(consented, ctx({ Alex: 'alex-1' })), [
    { kind: 'dispatch', id: 'root', agentId: 'alex-1' }
  ]);
});

test('an already-dispatched card is never dispatched twice', () => {
  const tasks = [
    card('build', { status: 'done' }),
    card('test', { dependsOn: ['build'], assignee: 'Cole', dispatchedAt: '2026-10-04T00:00:00Z' })
  ];
  assert.deepEqual(planFlow(tasks, ctx({ Cole: 'cole-1' })), []);
});

test('a blocked dependent is unblocked, and a blocked card with an open human ask is left alone', () => {
  const tasks = [
    card('build', { status: 'done' }),
    card('deploy', { status: 'blocked', dependsOn: ['build'] }),
    card('ask', { status: 'blocked', dependsOn: ['build'], humanQA: [{ q: 'which region?' }] })
  ];
  assert.deepEqual(planFlow(tasks, ctx()), [
    { kind: 'unblock', id: 'deploy' },
    { kind: 'stranded', id: 'deploy', reason: 'unblocked but has no assignee and no spawn spec' }
  ]);
  assert.equal(hasOpenHumanAsk(tasks[2]), true);
  assert.equal(hasOpenHumanAsk({ ...tasks[2], humanQA: [{ q: 'x', a: 'eu-west' }] }), false);
});

test('a card with a spawn spec spawns when allowed and is stranded when spawning is off', () => {
  const tasks = [
    card('build', { status: 'done' }),
    card('docs', { dependsOn: ['build'], spawn: { cwd: '/repo' } })
  ];
  assert.deepEqual(planFlow(tasks, ctx({}, true)), [
    { kind: 'spawn', id: 'docs', spawn: { cwd: '/repo' } }
  ]);
  const off = planFlow(tasks, ctx({}, false));
  assert.equal(off.length, 1);
  assert.equal(off[0].kind, 'stranded');
});

test('a dead assignee strands the card instead of mailing a ghost', () => {
  const tasks = [card('build', { status: 'done' }), card('test', { dependsOn: ['build'], assignee: 'Ghost' })];
  assert.deepEqual(planFlow(tasks, ctx({})), [
    { kind: 'stranded', id: 'test', reason: 'assignee "Ghost" is not on the floor' }
  ]);
});

test('unknown dependency ids do not freeze the plan', () => {
  const tasks = [card('test', { dependsOn: ['typo'], assignee: 'Cole' })];
  assert.deepEqual(planFlow(tasks, ctx({ Cole: 'cole-1' })), [
    { kind: 'dispatch', id: 'test', agentId: 'cole-1' }
  ]);
});

test('the dispatch contract names the card and the finished dependencies', () => {
  const { subject, body } = buildCardDispatch(
    card('test', { title: 'Run the suite', description: 'npm test', dependsOn: ['build'] }),
    { from: 'god' }
  );
  assert.match(subject, /\[card test\] Run the suite/);
  assert.match(body, /OBJECTIVE: Run the suite\nnpm test/);
  assert.match(body, /`build` finished/);
  assert.match(body, /"status": "done"/);
  assert.match(body, /"act": "done"/);
});

test('spawnWindow enforces a sliding cap and prunes old stamps', () => {
  const hour = 3_600_000;
  const now = 10 * hour;
  const stamps = [now - 2 * hour, now - 10, now - 20];
  const r = spawnWindow(stamps, now, 2, hour);
  assert.deepEqual(r.stamps, [now - 10, now - 20]);
  assert.equal(r.allowed, false);
  assert.equal(spawnWindow(stamps, now, 3, hour).allowed, true);
  assert.equal(spawnWindow(stamps, now, 0, hour).allowed, true);
});

test('pendingCardsFor lists an agent\'s open cards only', () => {
  const tasks = [
    card('a', { assignee: 'w', status: 'done' }),
    card('b', { assignee: 'w', status: 'todo' }),
    card('c', { assignee: 'w', status: 'doing' }),
    card('d', { assignee: 'other' })
  ];
  assert.deepEqual(pendingCardsFor('w', tasks).map((t) => t.id), ['b', 'c']);
});
