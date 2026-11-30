const assert = require('node:assert/strict');
const test = require('node:test');
const { readTopScores, saveTopScore, scoreQualifies, clearTopScores } = require('../score-store.js');

const STORAGE_KEY = 'bridgebuilder.topScores.v1';

function createStorage(initialValue = null) {
  const values = new Map();
  if (initialValue !== null) values.set(STORAGE_KEY, initialValue);

  return {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    }
  };
}

test('reads valid scores in descending order and ignores malformed entries', () => {
  const storage = createStorage(JSON.stringify([
    { name: 'Lower', score: 2, mode: 'Untimed Play' },
    { name: 'Invalid mode', score: 99, mode: 'Other' },
    { name: 'Higher', score: 8, mode: 'Timed Challenge', lastStage: 3 },
    { name: '   ', score: 20, mode: 'Untimed Play' },
    { name: 'Invalid score', score: '12', mode: 'Timed Challenge' }
  ]));

  assert.deepEqual(readTopScores(storage), [
    { name: 'Higher', score: 8, mode: 'Timed Challenge', lastStage: 3 },
    { name: 'Lower', score: 2, mode: 'Untimed Play' }
  ]);
});

test('limits loaded leaderboard to the ten highest scores', () => {
  const entries = Array.from({ length: 12 }, (_, index) => ({
    name: `Player ${index + 1}`,
    score: index + 1,
    mode: 'Untimed Play'
  }));
  const storage = createStorage(JSON.stringify(entries));

  const scores = readTopScores(storage);

  assert.equal(scores.length, 10);
  assert.equal(scores[0].score, 12);
  assert.equal(scores[9].score, 3);
});

test('qualifies positive scores until full, then requires a new high score', () => {
  assert.equal(scoreQualifies(1, []), true);
  assert.equal(scoreQualifies(0, []), false);

  const fullBoard = Array.from({ length: 10 }, (_, index) => ({
    score: 10 - index
  }));
  assert.equal(scoreQualifies(1, fullBoard), false);
  assert.equal(scoreQualifies(2, fullBoard), true);
});

test('saves a named score and keeps the leaderboard sorted and capped', () => {
  const initialScores = Array.from({ length: 10 }, (_, index) => ({
    name: `Player ${index + 1}`,
    score: 10 - index,
    mode: 'Untimed Play'
  }));
  const storage = createStorage(JSON.stringify(initialScores));

  assert.equal(saveTopScore({
    name: '  New Winner  ',
    score: 11,
    mode: 'Timed Challenge',
    lastStage: 4
  }, storage), true);

  const scores = readTopScores(storage);
  assert.equal(scores.length, 10);
  assert.deepEqual(scores[0], {
    name: 'New Winner',
    score: 11,
    mode: 'Timed Challenge',
    lastStage: 4
  });
  assert.equal(scores[9].score, 2);
});

test('does not save a score that does not qualify or has an invalid name', () => {
  const initialScores = Array.from({ length: 10 }, (_, index) => ({
    name: `Player ${index + 1}`,
    score: 10 - index,
    mode: 'Untimed Play'
  }));
  const storage = createStorage(JSON.stringify(initialScores));
  const before = storage.getItem(STORAGE_KEY);

  assert.equal(saveTopScore({
    name: 'New Player',
    score: 1,
    mode: 'Timed Challenge',
    lastStage: 1
  }, storage), false);
  assert.equal(saveTopScore({
    name: '   ',
    score: 20,
    mode: 'Timed Challenge',
    lastStage: 1
  }, storage), false);
  assert.equal(storage.getItem(STORAGE_KEY), before);
});

test('requires and records a last stage only for timed challenge scores', () => {
  const storage = createStorage();

  assert.equal(saveTopScore({
    name: 'Missing Stage',
    score: 4,
    mode: 'Timed Challenge'
  }, storage), false);
  assert.equal(saveTopScore({
    name: 'Timed Player',
    score: 5,
    mode: 'Timed Challenge',
    lastStage: 3
  }, storage), true);
  assert.equal(saveTopScore({
    name: 'Untimed Player',
    score: 2,
    mode: 'Untimed Play',
    lastStage: 99
  }, storage), true);

  assert.deepEqual(readTopScores(storage), [
    { name: 'Timed Player', score: 5, mode: 'Timed Challenge', lastStage: 3 },
    { name: 'Untimed Player', score: 2, mode: 'Untimed Play' }
  ]);
});

test('keeps older timed scores readable when they have no stage saved', () => {
  const storage = createStorage(JSON.stringify([
    { name: 'Legacy Player', score: 6, mode: 'Timed Challenge' }
  ]));

  assert.deepEqual(readTopScores(storage), [
    { name: 'Legacy Player', score: 6, mode: 'Timed Challenge' }
  ]);
});

test('clears saved scores without removing other browser storage values', () => {
  const storage = createStorage(JSON.stringify([
    { name: 'Player', score: 6, mode: 'Untimed Play' }
  ]));
  storage.setItem('another.preference', 'kept');

  assert.equal(clearTopScores(storage), true);
  assert.deepEqual(readTopScores(storage), []);
  assert.equal(storage.getItem('another.preference'), 'kept');
});
