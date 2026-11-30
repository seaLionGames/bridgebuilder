(function(root, createScoreStore) {
  const scoreStore = createScoreStore();

  if (typeof module === 'object' && module.exports) {
    module.exports = scoreStore;
  } else {
    root.ScoreStore = scoreStore;
  }
})(globalThis, function() {
  const STORAGE_KEY = 'bridgebuilder.topScores.v1';
  const MAX_ENTRIES = 10;
  const VALID_MODES = new Set(['Timed Challenge', 'Untimed Play']);

  function readTopScores(storage) {
    try {
      const storedScores = storage.getItem(STORAGE_KEY);
      if (!storedScores) return [];

      const scores = JSON.parse(storedScores);
      if (!Array.isArray(scores)) return [];

      return scores
        .filter(entry =>
          entry &&
          typeof entry.name === 'string' &&
          entry.name.trim().length > 0 &&
          Number.isInteger(entry.score) &&
          entry.score > 0 &&
          VALID_MODES.has(entry.mode)
        )
        .map(({ name, score, mode, lastStage }) => {
          const entry = { name, score, mode };
          if (mode === 'Timed Challenge' && Number.isInteger(lastStage) && lastStage > 0) {
            entry.lastStage = lastStage;
          }
          return entry;
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_ENTRIES);
    } catch (error) {
      console.error('Unable to read saved scores.', error);
      return [];
    }
  }

  function scoreQualifies(score, scores) {
    return score > 0 && (
      scores.length < MAX_ENTRIES ||
      score > scores[scores.length - 1].score
    );
  }

  function saveTopScore(entry, storage) {
    const scores = readTopScores(storage);
    if (
      !entry ||
      typeof entry.name !== 'string' ||
      entry.name.trim().length === 0 ||
      !Number.isInteger(entry.score) ||
      entry.score <= 0 ||
      !VALID_MODES.has(entry.mode) ||
      (entry.mode === 'Timed Challenge' && (!Number.isInteger(entry.lastStage) || entry.lastStage < 1)) ||
      !scoreQualifies(entry.score, scores)
    ) {
      return false;
    }

    const savedEntry = {
      name: entry.name.trim(),
      score: entry.score,
      mode: entry.mode
    };
    if (entry.mode === 'Timed Challenge') {
      savedEntry.lastStage = entry.lastStage;
    }
    scores.push(savedEntry);
    scores.sort((a, b) => b.score - a.score);

    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(scores.slice(0, MAX_ENTRIES)));
      return true;
    } catch (error) {
      console.error('Unable to save scores.', error);
      return false;
    }
  }

  function clearTopScores(storage) {
    try {
      storage.removeItem(STORAGE_KEY);
      return true;
    } catch (error) {
      console.error('Unable to clear saved scores.', error);
      return false;
    }
  }

  return { readTopScores, scoreQualifies, saveTopScore, clearTopScores };
});
