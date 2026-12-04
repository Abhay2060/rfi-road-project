export function chainage(metres) {
  return Math.floor(metres / 1000) + '+' + String(metres % 1000).padStart(3, '0');
}

export function formatRange({ startMetre, endMetre }) {
  return chainage(startMetre) + ' to ' + chainage(endMetre);
}

export function validRange(range, bounds) {
  return Number.isInteger(range?.startMetre) && Number.isInteger(range?.endMetre) &&
    range.startMetre < range.endMetre &&
    range.startMetre >= bounds.startMetre && range.endMetre <= bounds.endMetre;
}

export function overlaps(a, b) {
  return a.startMetre < b.endMetre && a.endMetre > b.startMetre;
}

export function mergeRanges(ranges) {
  const sorted = ranges.map(({ startMetre, endMetre }) => ({ startMetre, endMetre }))
    .sort((a, b) => a.startMetre - b.startMetre || a.endMetre - b.endMetre);
  const merged = [];
  for (const range of sorted) {
    const last = merged.at(-1);
    if (last && range.startMetre <= last.endMetre) {
      last.endMetre = Math.max(last.endMetre, range.endMetre);
    } else {
      merged.push(range);
    }
  }
  return merged;
}

export function subtractRanges(bounds, cover) {
  const gaps = [];
  let cursor = bounds.startMetre;
  for (const range of mergeRanges(cover)) {
    if (!overlaps(bounds, range)) continue;
    const startMetre = Math.max(bounds.startMetre, range.startMetre);
    if (cursor < startMetre) gaps.push({ startMetre: cursor, endMetre: startMetre });
    cursor = Math.min(bounds.endMetre, range.endMetre);
  }
  if (cursor < bounds.endMetre) gaps.push({ startMetre: cursor, endMetre: bounds.endMetre });
  return gaps;
}

export function unionLength(ranges) {
  return mergeRanges(ranges).reduce((total, range) => total + range.endMetre - range.startMetre, 0);
}
