import { Router } from 'express';
import { openStatuses, Plan, Rfi, statuses } from '../models.js';
import { allow } from '../middleware/auth.js';
import { getPackage } from '../services/packages.js';
import { approvedRanges } from '../services/rfi.js';
import { fail, id } from '../utils/http.js';
import { withPackageLock } from '../utils/lock.js';
import { chainageSegments, layerTotals } from '../utils/reporting.js';

function reportMonth(month) {
  if (typeof month !== 'string' || !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    fail(400, 'Month must be in YYYY-MM format.');
  }
  return month;
}

export const plans = Router();
plans.use(allow('project-manager'));

plans.get('/', async (req, res) => {
  const month = reportMonth(req.query.month);
  const pkg = await getPackage(req.query.packageId);
  res.json(await Plan.find({ packageId: pkg._id, month }).select('layer plannedMetres -_id'));
});

plans.put('/', async (req, res) => {
  const { packageId, month: rawMonth, targets } = req.body ?? {};
  const month = reportMonth(rawMonth);
  const result = await withPackageLock(id(packageId, 'Package ID'), async () => {
    const pkg = await getPackage(packageId);
    const length = pkg.endMetre - pkg.startMetre;
    if (!targets || typeof targets !== 'object' || Array.isArray(targets) ||
        Object.keys(targets).length !== pkg.layers.length ||
        !pkg.layers.every(layer => Object.hasOwn(targets, layer))) {
      fail(400, 'Enter one target for each of the six package layers.');
    }
    const otherPlans = await Plan.find({ packageId: pkg._id, month: { $ne: month } }).lean();
    const operations = pkg.layers.map(layer => {
      const plannedMetres = targets[layer];
      if (!Number.isInteger(plannedMetres) || plannedMetres < 0 || plannedMetres > length) {
        fail(400, layer + ' target must be a whole number from 0 to ' + length + ' metres.');
      }
      const alreadyPlanned = otherPlans.filter(plan => plan.layer === layer)
        .reduce((total, plan) => total + plan.plannedMetres, 0);
      if (alreadyPlanned + plannedMetres > length) {
        fail(409, layer + ' targets across all months cannot exceed ' + length + ' metres.');
      }
      return { updateOne: {
        filter: { packageId: pkg._id, layer, month },
        update: { $set: { plannedMetres } },
        upsert: true,
      } };
    });
    await Plan.bulkWrite(operations);
    return Plan.find({ packageId: pkg._id, month }).select('layer plannedMetres -_id');
  });
  res.json(result);
});

export const progress = Router();
progress.use(allow('project-manager'));

progress.get('/', async (req, res) => {
  const month = reportMonth(req.query.month);
  const pkg = await getPackage(req.query.packageId);
  const [rfis, monthlyPlans] = await Promise.all([
    Rfi.find({ packageId: pkg._id }).lean(),
    Plan.find({ packageId: pkg._id, month }).lean(),
  ]);
  const counts = Object.fromEntries(statuses.map(status => [status, 0]));
  for (const rfi of rfis) counts[rfi.status] += 1;
  const groups = Map.groupBy(rfis, rfi => rfi.layer);
  const length = pkg.endMetre - pkg.startMetre;
  const layerProgress = pkg.layers.map((layer, index) => {
    const records = groups.get(layer) ?? [];
    const planned = monthlyPlans.find(plan => plan.layer === layer)?.plannedMetres ?? null;
    const lowerLayer = pkg.layers[index - 1];
    return {
      layer,
      ...layerTotals(records, planned, month, length),
      segments: chainageSegments(
        pkg,
        approvedRanges(records),
        records.filter(rfi => openStatuses.includes(rfi.status)),
        lowerLayer,
        approvedRanges(groups.get(lowerLayer) ?? []),
      ),
    };
  });
  res.json({ month, length, startMetre: pkg.startMetre, endMetre: pkg.endMetre, counts, layers: layerProgress });
});
