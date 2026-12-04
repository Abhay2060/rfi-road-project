import { Router } from 'express';
import { Rfi, layers, statuses } from '../models.js';
import { allow } from '../middleware/auth.js';
import { fail, id } from '../utils/http.js';
import { createDraft, editDraft, readRfi, rejectedRanges, revise, transition } from '../services/rfi.js';

export const rfis = Router();
const contractor = allow('contractor');
rfis.use(allow('contractor', 'engineer'));

rfis.get('/', async (req, res) => {
  const { packageId, layer, status } = req.query;
  const filter = {};
  if (req.user.role === 'contractor') filter.contractorId = req.user._id;
  if (packageId !== undefined) filter.packageId = id(packageId, 'Package ID');
  if (layer !== undefined) {
    if (!layers.includes(layer)) fail(400, 'Invalid layer filter.');
    filter.layer = layer;
  }
  if (status !== undefined) {
    if (!statuses.includes(status)) fail(400, 'Invalid status filter.');
    filter.status = status;
  }
  res.json(await Rfi.find(filter).sort({ baseNumber: 1, revision: 1 }));
});

rfis.get('/:id', async (req, res) => {
  const rfi = await readRfi(req.params.id, req.user);
  const filter = { baseNumber: rfi.baseNumber };
  if (req.user.role === 'contractor') filter.contractorId = req.user._id;
  res.json({
    ...rfi.toJSON(),
    rejectedRanges: rejectedRanges(rfi),
    history: await Rfi.find(filter).select('baseNumber revision status startMetre endMetre').sort('revision'),
  });
});

rfis.post('/', contractor, async (req, res) => res.status(201).json(await createDraft(req.user, req.body ?? {})));
rfis.patch('/:id', contractor, async (req, res) => res.json(await editDraft(req.params.id, req.user, req.body ?? {})));
rfis.post('/:id/revise', contractor, async (req, res) => res.status(201).json(await revise(req.params.id, req.user, req.body ?? {})));
rfis.post('/:id/actions/:action', async (req, res) =>
  res.json(await transition(req.params.id, req.user, req.params.action, req.body ?? {})));

