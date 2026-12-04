const pending = new Map();

export async function withLock(key, operation) {
  const previous = pending.get(key);
  let release;
  const current = new Promise(resolve => { release = resolve; });
  pending.set(key, current);
  await previous;
  try {
    return await operation();
  } finally {
    if (pending.get(key) === current) pending.delete(key);
    release();
  }
}

export function withPackageLock(packageId, operation) {
  return withLock('package:' + String(packageId).toLowerCase(), operation);
}
