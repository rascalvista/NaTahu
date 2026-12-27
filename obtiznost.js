'use strict';
// An old 6–8 column CSV has no level. Keep it playable in the original mix.
const Difficulty = (() => {
  const labels = ['Původní mix', 'Dětská', 'Střední', 'Těžší', 'Těžké'];
  const valid = (value) => Number.isInteger(value) && value >= 0 && value < labels.length;
  function matches(row, level = 0) {
    if (level === 0) return row[9] !== '0';
    return Number(row[8] || (row[6] === '1' ? 1 : 2)) === level;
  }
  return { labels, valid, matches };
})();
