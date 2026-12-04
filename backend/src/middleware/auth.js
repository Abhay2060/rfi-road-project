import jwt from 'jsonwebtoken';
import { User } from '../models.js';
import { fail } from '../utils/http.js';

export function sessionCookie(secure) {
  const name = secure ? '__Host-rfi_session' : 'rfi_session';
  return {
    name,
    options: { path: '/', httpOnly: true, secure, sameSite: 'lax' },
    read: req => req.get('cookie')?.split(';').map(part => part.trim())
      .find(part => part.startsWith(name + '='))?.slice(name.length + 1),
  };
}

export function authenticate(secret, session) {
  return async (req, res, next) => {
    const match = /^Bearer (\S+)$/i.exec(req.get('authorization') || '');
    const token = session.read(req) || match?.[1];
    if (!token) fail(401, 'Sign in to continue.');
    let payload;
    try {
      payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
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
