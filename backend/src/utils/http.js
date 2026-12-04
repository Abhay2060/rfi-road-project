import mongoose from 'mongoose';

export function fail(status, message, details) {
  throw Object.assign(new Error(message), { status, details });
}

export function id(value, label = 'ID') {
  if (!mongoose.isObjectIdOrHexString(value)) fail(400, label + ' must be a valid ID.');
  return value;
}

export function string(value, label, { required = true, max = 2000 } = {}) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    fail(400, label + ' must be ' + (required ? 'nonempty ' : '') + 'text of at most ' + max + ' characters.');
  }
  return value.trim();
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.code === 11000) return res.status(409).json({ message: 'A record with those values already exists.' });
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ message: error.message, ...error.details });
  }
  console.error(error);
  return res.status(500).json({ message: 'The server could not complete the request.' });
}
