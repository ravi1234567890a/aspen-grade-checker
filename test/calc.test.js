const test = require('node:test');
const assert = require('node:assert');
const { average, needed } = require('../public/calc.js');

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('weighted average', () => {
  // Tests 60%: 85/100, Homework 40%: 10/10 -> 0.6*85 + 0.4*100 = 91
  close(average([{ weight: 60, earned: 85, possible: 100 }, { weight: 40, earned: 10, possible: 10 }]), 91);
});

test('weighted average skips categories with nothing graded', () => {
  close(average([{ weight: 60, earned: 85, possible: 100 }, { weight: 40, earned: 0, possible: 0 }]), 85);
});

test('total points when there are no weights', () => {
  close(average([{ weight: 0, earned: 45, possible: 50 }, { weight: 0, earned: 9, possible: 10 }]), 90);
  assert.strictEqual(average([{ weight: 0, earned: 0, possible: 0 }]), null);
});

test('needed score, weighted, matches the average it produces', () => {
  const cats = [{ weight: 60, earned: 85, possible: 100 }, { weight: 40, earned: 10, possible: 10 }];
  const x = needed(cats, 0, 2, 50, 90); // two 50-point tests
  // check: put x% on 100 more points and the average should be 90
  const after = [{ weight: 60, earned: 85 + x, possible: 200 }, cats[1]];
  close(average(after), 90);
});

test('needed score, total points', () => {
  const cats = [{ weight: 0, earned: 80, possible: 100 }];
  close(needed(cats, 0, 1, 100, 85), 90);
});

test('needed score into an empty category', () => {
  const cats = [{ weight: 60, earned: 0, possible: 0 }, { weight: 40, earned: 9, possible: 10 }];
  // 0.6*x + 0.4*90 = 90 -> x = 90
  close(needed(cats, 0, 1, 100, 90), 90);
});

test('no answer without a weight or points', () => {
  const cats = [{ weight: 0, earned: 5, possible: 10 }, { weight: 50, earned: 9, possible: 10 }];
  assert.strictEqual(needed(cats, 0, 1, 100, 90), null);
  assert.strictEqual(needed(cats, 1, 0, 100, 90), null);
});
