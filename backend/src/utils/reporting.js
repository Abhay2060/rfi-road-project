import { mergeRanges, subtractRanges, unionLength } from './intervals.js';

const reportingMonth = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit',
});

export function monthOf(date) {
  const parts = reportingMonth.formatToParts(date);
  return parts.find(part => part.type === 'year').value.padStart(4, '0') + '-' +
    parts.find(part => part.type === 'month').value;
}

export function layerTotals(rfis, plannedMetres, month, length) {
  const monthly = [];
  const cumulative = [];
  for (const rfi of rfis) {
    if (!rfi.decision?.at || !['Approved', 'Partly Approved'].includes(rfi.status)) continue;
    const decidedMonth = monthOf(rfi.decision.at);
    if (decidedMonth === month) monthly.push(...rfi.approvedRanges);
    if (decidedMonth <= month) cumulative.push(...rfi.approvedRanges);
  }
  const actualMetres = unionLength(monthly);
  const cumulativeMetres = unionLength(cumulative);
  return {
    plannedMetres, actualMetres, cumulativeMetres,
    varianceMetres: actualMetres - (plannedMetres ?? 0),
    completionPercent: cumulativeMetres / length * 100,
    achievementPercent: plannedMetres > 0 ? actualMetres / plannedMetres * 100 : null,
  };
}

export function chainageSegments(bounds, approved, open, lowerLayer, lowerApprovals) {
  const occupied = [...approved, ...open];
  const available = subtractRanges(bounds, occupied);
  const blocked = lowerLayer
    ? available.flatMap(range => subtractRanges(range, lowerApprovals))
    : [];
  const unstarted = available.flatMap(range => subtractRanges(range, blocked));
  const segments = [
    ...mergeRanges(approved).map(range => ({ ...range, type: 'approved' })),
    ...mergeRanges(open).map(range => ({ ...range, type: 'open' })),
    ...mergeRanges(blocked).map(range => ({ ...range, type: 'blocked', lowerLayer })),
    ...mergeRanges(unstarted).map(range => ({ ...range, type: 'unstarted' })),
  ];
  return segments.sort((a, b) => a.startMetre - b.startMetre);
}
