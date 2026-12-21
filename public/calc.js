// categories: [{weight, earned, possible}], next test: category index, count, points each
function pooled(cats) { return !cats.some((c) => c.weight > 0); } // no weights = total points

function average(cats) {
  if (pooled(cats)) {
    const e = cats.reduce((s, c) => s + c.earned, 0), p = cats.reduce((s, c) => s + c.possible, 0);
    return p ? (100 * e) / p : null;
  }
  const used = cats.filter((c) => c.weight > 0 && c.possible > 0);
  const w = used.reduce((s, c) => s + c.weight, 0);
  return w ? (100 * used.reduce((s, c) => s + (c.weight * c.earned) / c.possible, 0)) / w : null;
}

// percent needed on each of the next `count` tests to finish at `target`
function needed(cats, k, count, points, target) {
  const n = count * points;
  if (!(n > 0) || !cats[k]) return null;
  if (pooled(cats)) {
    const e = cats.reduce((s, c) => s + c.earned, 0), p = cats.reduce((s, c) => s + c.possible, 0);
    return (100 * ((target / 100) * (p + n) - e)) / n;
  }
  const t = cats[k];
  if (!(t.weight > 0)) return null;
  const others = cats.filter((c, i) => i !== k && c.weight > 0 && c.possible > 0);
  const W = t.weight + others.reduce((s, c) => s + c.weight, 0);
  const rest = others.reduce((s, c) => s + (c.weight * c.earned) / c.possible, 0);
  const catNeeded = ((target / 100) * W - rest) / t.weight;
  return (100 * (catNeeded * (t.possible + n) - t.earned)) / n;
}

if (typeof module !== 'undefined') module.exports = { average, needed };
