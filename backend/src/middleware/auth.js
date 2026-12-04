import jwt from 'jsonwebtoken';
import { User } from '../models.js';
import { fail } from '../utils/http.js';

export function authenticate(secret) {
  return async (req, res, next) => {
    const match = /^Bearer (\S+)$/i.exec(req.get('authorization') || '');
    if (!match) fail(401, 'Sign in to continue.');
    let payload;
    try {
      payload = jwt.verify(match[1], secret, { algorithms: ['HS256'] });
    } catch {
      fail(401, 'Your session has expired or is invalid. Sign in again.');
    }
    req.user = await User.findById(payload.sub);
    if (!req.user) fail(401, 'This account is unavailable.');
    next();
  };
}

export function allow(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) fail(403, 'Your role cannot perform this action.');
    next();
  };
}
