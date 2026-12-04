import { approvalStatuses, Counter, openStatuses, Rfi } from '../models.js';
import { fail, id, string } from '../utils/http.js';
import { formatRange, mergeRanges, overlaps, subtractRanges, validRange } from '../utils/intervals.js';
import { withPackageLock } from '../utils/lock.js';
import { getPackage } from './packages.js';

export async function readRfi(rfiId, user) {
  const rfi = await Rfi.findById(id(rfiId, 'RFI ID'));
  if (!rfi) fail(404, 'RFI not found.');
  if (user.role === 'contractor' && String(rfi.contractorId) !== user.id) {
    fail(403, 'You can only access your own RFIs.');
  }
  return rfi;
}

export function assertLayer(pkg, layer) {
  if (!pkg.layers.includes(layer)) fail(400, 'Select a valid layer for this package.');
}

function assertRange(range, bounds) {
  if (!validRange(range, bounds)) {
    fail(400, 'Enter increasing whole-metre chainages within ' + formatRange(bounds) + '.');
  }
}

function fieldsForDraft(pkg, input) {
  if (Object.hasOwn(input, 'status')) fail(409, 'Change RFI status through a workflow action.');
  const { layer, startMetre, endMetre, remarks = '' } = input;
  assertLayer(pkg, layer);
  assertRange({ startMetre, endMetre }, pkg);
  return { packageId: pkg._id, layer, startMetre, endMetre, remarks: string(remarks, 'Remarks', { required: false }) };
}

async function allocateNumber(pkg, layer) {
  const counter = await Counter.findOneAndUpdate(
    { _id: pkg.id + '/' + layer },
    { $inc: { sequence: 1 } },
    { upsert: true, new: true },
  );
  return { sequence: counter.sequence, baseNumber: pkg.code + '/' + layer + '/' + String(counter.sequence).padStart(4, '0') };
}

export function createDraft(user, input) {
  return withPackageLock(id(input.packageId, 'Package ID'), async () => {
    const pkg = await getPackage(input.packageId);
    const fields = fieldsForDraft(pkg, input);
    return Rfi.create({ ...fields, ...await allocateNumber(pkg, fields.layer), contractorId: user._id });
  });
}

async function updateRfi(rfi, fields, user) {
  const match = { _id: rfi._id, status: rfi.status };
  if (user.role === 'contractor') match.contractorId = user._id;
  const updated = await Rfi.findOneAndUpdate(match, { $set: fields }, { new: true, runValidators: true });
  if (!updated) fail(409, 'The RFI changed. Reload it and try again.');
  return updated;
}

export async function editDraft(rfiId, user, input) {
  const initial = await readRfi(rfiId, user);
  if (Object.hasOwn(input, 'status')) fail(409, 'Change RFI status through a workflow action.');
  const originalPackage = String(initial.packageId);
  const nextPackage = String(id(input.packageId ?? originalPackage, 'Package ID')).toLowerCase();
  const operation = async () => {
    const rfi = await readRfi(rfiId, user);
    if (String(rfi.packageId) !== originalPackage) fail(409, 'The RFI changed package. Reload it and try again.');
    if (rfi.status !== 'Draft') fail(409, 'Only a Draft can be edited.');
    const pkg = await getPackage(nextPackage);
    const fields = fieldsForDraft(pkg, {
      layer: input.layer ?? rfi.layer,
      startMetre: input.startMetre ?? rfi.startMetre,
      endMetre: input.endMetre ?? rfi.endMetre,
      remarks: input.remarks ?? rfi.remarks,
    });
    const renumber = originalPackage !== nextPackage || fields.layer !== rfi.layer;
    const resized = fields.startMetre !== rfi.startMetre || fields.endMetre !== rfi.endMetre;
    if (rfi.revision && (renumber || resized)) fail(409, 'Revisions keep the package, layer and rejected stretch of the source.');
    if (renumber) Object.assign(fields, await allocateNumber(pkg, fields.layer));
    return updateRfi(rfi, fields, user);
  };
  const keys = [...new Set([originalPackage, nextPackage])].sort();
  return keys.reduceRight((next, key) => () => withPackageLock(key, next), operation)();
}

export function approvedRanges(records) {
  return records.filter(record => approvalStatuses.includes(record.status)).flatMap(record => record.approvedRanges);
}

export function reservedRanges(records) {
  return [...approvedRanges(records), ...records.filter(record => openStatuses.includes(record.status))];
}

async function validateSubmission(rfi) {
  const pkg = await getPackage(rfi.packageId);
  assertLayer(pkg, rfi.layer);
  assertRange(rfi, pkg);
  const lowerLayer = pkg.layers[pkg.layers.indexOf(rfi.layer) - 1];
  if (lowerLayer) {
    const lower = await Rfi.find({ packageId: rfi.packageId, layer: lowerLayer, status: { $in: approvalStatuses } }).lean();
    const missingRanges = subtractRanges(rfi, approvedRanges(lower));
    if (missingRanges.length) {
      fail(409, lowerLayer + ' not approved on ' + missingRanges.map(formatRange).join(', '),
        { lowerLayer, missingRanges });
    }
  }
  const sameLayer = await Rfi.find({
    packageId: rfi.packageId, layer: rfi.layer, status: { $in: [...openStatuses, ...approvalStatuses] },
  }).lean();
  const conflict = reservedRanges(sameLayer).find(range => overlaps(range, rfi));
  if (conflict) fail(409, rfi.layer + ' already has an open or approved RFI on ' + formatRange(conflict) + '.');
}

const transitions = {
  submit: { from: 'Draft', to: 'Submitted', role: 'contractor' },
  schedule: { from: 'Submitted', to: 'Scheduled', role: 'engineer' },
  inspect: { from: 'Scheduled', to: 'Inspected', role: 'engineer' },
  approve: { from: 'Inspected', to: 'Approved', role: 'engineer' },
  reject: { from: 'Inspected', to: 'Rejected', role: 'engineer' },
  partlyApprove: { from: 'Inspected', to: 'Partly Approved', role: 'engineer' },
};

function decisionRanges(rfi, status, ranges) {
  if (status === 'Approved') return [{ startMetre: rfi.startMetre, endMetre: rfi.endMetre }];
  if (status === 'Rejected') return [];
  if (!Array.isArray(ranges) || !ranges.length || ranges.some(range => !validRange(range, rfi))) {
    fail(400, 'Enter one or more approved subranges inside the RFI.');
  }
  const sorted = [...ranges].sort((a, b) => a.startMetre - b.startMetre);
  if (sorted.some((range, index) => index > 0 && overlaps(range, sorted[index - 1]))) {
    fail(400, 'Approved subranges may touch but cannot overlap.');
  }
  const merged = mergeRanges(sorted);
  if (!subtractRanges(rfi, merged).length) fail(400, 'Use full approval when the entire RFI is approved.');
  return merged;
}

export async function transition(rfiId, user, action, input) {
  const rule = Object.hasOwn(transitions, action) ? transitions[action] : null;
  if (!rule) fail(400, 'Select a valid workflow action.');
  if (user.role !== rule.role) fail(403, 'Your role cannot perform this action.');
  const initial = await readRfi(rfiId, user);
  return withPackageLock(initial.packageId, async () => {
    const rfi = await readRfi(rfiId, user);
    if (!rfi.packageId.equals(initial.packageId)) fail(409, 'The RFI changed package. Reload it and try again.');
    if (rfi.status !== rule.from) {
      fail(409, 'Cannot move from ' + rfi.status + ' to ' + rule.to + '. This action requires ' + rule.from + '.');
    }
    const fields = { status: rule.to };
    if (action === 'submit') await validateSubmission(rfi);
    if (action === 'schedule') {
      const date = new Date(input.date);
      const isoDateTime = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
      if (typeof input.date !== 'string' || !isoDateTime.test(input.date) ||
          !Number.isFinite(date.getTime()) ||
          !new Date(input.date.slice(0, 10) + 'T00:00:00Z').toJSON()?.startsWith(input.date.slice(0, 10))) {
        fail(400, 'Enter a valid inspection date and time.');
      }
      fields.schedule = { date, engineerId: user._id };
    }
    if (action === 'inspect') {
      fields.inspection = { remarks: string(input.remarks, 'Inspection remarks'), at: new Date(), engineerId: user._id };
    }
    if (rule.from === 'Inspected') {
      fields.approvedRanges = decisionRanges(rfi, rule.to, input.approvedRanges);
      fields.decision = {
        remarks: string(input.remarks ?? '', 'Decision remarks', { required: rule.to !== 'Approved' }),
        at: new Date(),
        engineerId: user._id,
      };
    }
    return updateRfi(rfi, fields, user);
  });
}

export function rejectedRanges(rfi) {
  return ['Rejected', 'Partly Approved'].includes(rfi.status) ? subtractRanges(rfi, rfi.approvedRanges) : [];
}

export async function revise(rfiId, user, input) {
  const initial = await readRfi(rfiId, user);
  return withPackageLock(initial.packageId, async () => {
    const source = await readRfi(rfiId, user);
    const gaps = rejectedRanges(source);
    if (!gaps.length) fail(409, 'Only rejected work can be revised.');
    const requested = input.startMetre === undefined && input.endMetre === undefined && gaps.length === 1 ? gaps[0] : input;
    const range = gaps.find(gap => gap.startMetre === requested.startMetre && gap.endMetre === requested.endMetre);
    if (!range) fail(400, 'Choose one complete rejected stretch to revise.', { rejectedRanges: gaps });
    const chain = await Rfi.find({ baseNumber: source.baseNumber }).sort({ revision: -1 }).lean();
    if (chain.some(rfi => rfi.revision && rfi.status === 'Draft' && overlaps(rfi, range)) ||
        reservedRanges(chain).some(reserved => overlaps(reserved, range))) {
      fail(409, 'This stretch already has active or approved work in the revision history.');
    }
    return Rfi.create({
      ...range,
      packageId: source.packageId, layer: source.layer, contractorId: source.contractorId,
      baseNumber: source.baseNumber, sequence: source.sequence, revision: chain[0].revision + 1,
      sourceId: source._id,
      remarks: string(input.remarks ?? '', 'Remarks', { required: false }),
    });
  });
}
