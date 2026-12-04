import { Package } from '../models.js';
import { fail, id } from '../utils/http.js';

export async function getPackage(packageId) {
  const item = await Package.findById(id(packageId, 'Package ID'));
  if (!item) fail(404, 'Package not found.');
  return item;
}
