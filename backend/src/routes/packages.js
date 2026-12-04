import { Router } from 'express';
import { Package, Rfi, layers } from '../models.js';
import { allow } from '../middleware/auth.js';
import { fail, id, string } from '../utils/http.js';
import { withPackageLock } from '../utils/lock.js';
import { getPackage } from '../services/packages.js';

function packageFields(body, creating) {
  const fields = {};
  if ((body.startMetre !== undefined && body.startMetre !== 0) ||
      (body.endMetre !== undefined && body.endMetre !== 20000)) {
    fail(400, 'Packages must run from 0+000 to 20+000.');
  }
  if (creating || body.code !== undefined) {
    fields.code = string(body.code, 'Package code', { max: 16 }).toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(fields.code)) fail(400, 'Package codes may contain letters, digits and hyphens.');
  }
  if (creating || body.name !== undefined) fields.name = string(body.name, 'Package name', { max: 120 });
  if (body.layers !== undefined) {
    if (!Array.isArray(body.layers) || body.layers.length !== layers.length ||
        layers.some(layer => !body.layers.includes(layer))) {
      fail(400, 'Layer order must include each of the six standard layers once.');
    }
    fields.layers = body.layers;
  }
  return fields;
}

export const packages = Router();
packages.get('/', async (req, res) => res.json(await Package.find().sort('code')));
packages.post('/', allow('admin'), async (req, res) => {
  res.status(201).json(await Package.create(packageFields(req.body ?? {}, true)));
});
packages.patch('/:id', allow('admin'), async (req, res) => {
  const fields = packageFields(req.body ?? {}, false);
  const item = await withPackageLock(id(req.params.id), async () => {
    const pkg = await getPackage(req.params.id);
    const changesIdentity = fields.code !== undefined && fields.code !== pkg.code;
    const changesOrder = fields.layers && fields.layers.some((layer, index) => layer !== pkg.layers[index]);
    if ((changesIdentity || changesOrder) && await Rfi.exists({ packageId: pkg._id })) {
      fail(409, 'Package code and layer order are locked once RFIs exist.');
    }
    pkg.set(fields);
    return pkg.save();
  });
  res.json(item);
});
