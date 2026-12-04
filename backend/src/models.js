import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const objectId = Schema.Types.ObjectId;
export const roles = ['admin', 'contractor', 'engineer', 'project-manager'];
export const layers = ['Embankment', 'Subgrade', 'GSB', 'WMM', 'DBM', 'BC'];
export const statuses = ['Draft', 'Submitted', 'Scheduled', 'Inspected', 'Approved', 'Rejected', 'Partly Approved'];
export const openStatuses = ['Submitted', 'Scheduled', 'Inspected'];
export const approvalStatuses = ['Approved', 'Partly Approved'];

export const User = model('User', new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  role: { type: String, enum: roles, required: true },
  passwordHash: { type: String, required: true, select: false },
}, { timestamps: true }));

export const Package = model('Package', new Schema({
  code: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  startMetre: { type: Number, default: 0, enum: [0] },
  endMetre: { type: Number, default: 20000, enum: [20000] },
  layers: { type: [String], default: () => [...layers] },
}, { timestamps: true }));

const rangeSchema = new Schema({ startMetre: Number, endMetre: Number }, { _id: false });
const rfiSchema = new Schema({
  packageId: { type: objectId, ref: 'Package', required: true },
  contractorId: { type: objectId, ref: 'User', required: true },
  layer: { type: String, required: true },
  startMetre: { type: Number, required: true },
  endMetre: { type: Number, required: true },
  status: { type: String, enum: statuses, default: 'Draft' },
  baseNumber: { type: String, required: true },
  sequence: { type: Number, required: true },
  revision: { type: Number, default: 0 },
  sourceId: { type: objectId, ref: 'Rfi' },
  remarks: { type: String, default: '' },
  schedule: { date: Date, engineerId: objectId },
  inspection: { remarks: String, at: Date, engineerId: objectId },
  decision: { remarks: String, at: Date, engineerId: objectId },
  approvedRanges: [rangeSchema],
}, { timestamps: true, toJSON: { virtuals: true } });
rfiSchema.virtual('number').get(function () {
  return this.revision ? this.baseNumber + '/R' + this.revision : this.baseNumber;
});
rfiSchema.index({ baseNumber: 1, revision: 1 }, { unique: true });
rfiSchema.index({ packageId: 1, layer: 1, sequence: 1 }, {
  unique: true, partialFilterExpression: { revision: 0 },
});
rfiSchema.index({ packageId: 1, layer: 1, status: 1 });
export const Rfi = model('Rfi', rfiSchema);

export const Counter = model('Counter', new Schema({
  _id: String,
  sequence: { type: Number, required: true },
}));

const planSchema = new Schema({
  packageId: { type: objectId, ref: 'Package', required: true },
  layer: { type: String, required: true },
  month: { type: String, required: true },
  plannedMetres: { type: Number, required: true },
}, { timestamps: true });
planSchema.index({ packageId: 1, layer: 1, month: 1 }, { unique: true });
export const Plan = model('Plan', planSchema);
