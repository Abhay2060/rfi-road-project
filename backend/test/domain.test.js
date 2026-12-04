import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withPackageLock } from '../src/utils/lock.js';
import { formatRange, overlaps, subtractRanges, unionLength, validRange } from '../src/utils/intervals.js';
import { chainageSegments, layerTotals, monthOf } from '../src/utils/reporting.js';

const span = (startMetre, endMetre) => ({ startMetre, endMetre });

test('half-open intervals clip, merge adjacent approvals, and expose every gap', () => {
  assert.equal(validRange(span(0, 20100), span(0, 20000)), false);
  assert.equal(validRange(span(1.5, 10), span(0, 20)), false);
  assert.equal(overlaps(span(0, 500), span(500, 1000)), false);
  assert.equal(formatRange(span(10500, 10700)), '10+500 to 10+700');
  assert.deepEqual(subtractRanges(span(100, 1000), [
    span(800, 1200), span(0, 200), span(400, 500), span(500, 600),
  ]), [span(200, 400), span(600, 800)]);
  assert.equal(unionLength([span(0, 500), span(400, 600), span(600, 800)]), 800);
});

test('package lock serializes writes and releases after an error', async () => {
  const actions = [];
  const first = withPackageLock('PKG1', async () => {
    actions.push('first');
    await new Promise(resolve => setImmediate(resolve));
    actions.push('finished');
    throw new Error('invalid submission');
  });
  const second = withPackageLock('pkg1', () => actions.push('second'));
  await assert.rejects(first, /invalid submission/);
  await second;
  assert.deepEqual(actions, ['first', 'finished', 'second']);
});

test('month uses the Kolkata boundary and counts only the union of approvals', () => {
  const prior = new Date('2026-05-31T18:29:59.999Z');
  const current = new Date('2026-05-31T18:30:00.000Z');
  assert.equal(monthOf(prior), '2026-05');
  assert.equal(monthOf(current), '2026-06');
  const rfis = [
    { status: 'Approved', decision: { at: prior }, approvedRanges: [span(0, 500)] },
    { status: 'Partly Approved', decision: { at: current }, approvedRanges: [span(500, 800), span(750, 900)] },
    { status: 'Rejected', decision: { at: current }, approvedRanges: [span(900, 2000)] },
  ];
  assert.deepEqual(layerTotals(rfis, 500, '2026-06', 20000), {
    plannedMetres: 500, actualMetres: 400, cumulativeMetres: 900, varianceMetres: -100,
    completionPercent: 4.5, achievementPercent: 80,
  });
  assert.equal(layerTotals(rfis, 0, '2026-06', 20000).achievementPercent, null);
});

test('chainage bars show blocked gaps only outside open and approved work', () => {
  assert.deepEqual(chainageSegments(span(0, 1200), [span(0, 200)], [span(200, 300)], 'GSB', [span(0, 500)]), [
    { ...span(0, 200), type: 'approved' },
    { ...span(200, 300), type: 'open' },
    { ...span(300, 500), type: 'unstarted' },
    { ...span(500, 1200), type: 'blocked', lowerLayer: 'GSB' },
  ]);
});
