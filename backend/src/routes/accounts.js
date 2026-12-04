import { Router } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { User, roles } from '../models.js';
import { allow } from '../middleware/auth.js';
import { fail, id, string } from '../utils/http.js';

export function publicUser({ _id, name, email, role }) {
  return { _id, name, email, role };
}

function emailAddress(value) {
  const email = string(value, 'Email', { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
  return email;
}

async function accountFields(body, creating) {
  const fields = {};
  if (creating || body.name !== undefined) fields.name = string(body.name, 'Name', { max: 120 });
  if (creating || body.email !== undefined) fields.email = emailAddress(body.email);
  if (creating || body.role !== undefined) {
    if (!roles.includes(body.role)) fail(400, 'Select a valid role.');
    fields.role = body.role;
  }
  if (creating || body.password !== undefined) {
    const password = body.password;
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      fail(400, 'Password must be at least 8 characters and at most 72 bytes.');
    }
    fields.passwordHash = await bcrypt.hash(password, 12);
  }
  return fields;
}

const sessionDuration = 8 * 60 * 60;
const inviteVariables = {
  admin: 'SIGNUP_ADMIN_CODE',
  contractor: 'SIGNUP_CONTRACTOR_CODE',
  engineer: 'SIGNUP_ENGINEER_CODE',
  'project-manager': 'SIGNUP_MANAGER_CODE',
};

function checkInvite(role, code) {
  if (!roles.includes(role)) fail(400, 'Select a valid role.');
  const expected = process.env[inviteVariables[role]];
  const configuredCodes = Object.values(inviteVariables).map(name => process.env[name]);
  if (!expected || expected.length < 24 || configuredCodes.filter(value => value === expected).length !== 1) {
    fail(403, 'Signup is unavailable for this role. Contact the project administrator.');
  }
  const digest = value => createHash('sha256').update(value).digest();
  if (typeof code !== 'string' || code.length > 256 || !timingSafeEqual(digest(code), digest(expected))) {
    fail(403, 'The signup code is invalid for the selected role.');
  }
}

export function authRoutes(secret, auth, session) {
  const router = Router();
  function signIn(res, user, status = 200) {
    const token = jwt.sign({}, secret, {
      subject: String(user._id), expiresIn: sessionDuration, algorithm: 'HS256',
    });
    res.cookie(session.name, token, { ...session.options, maxAge: sessionDuration * 1000 });
    res.status(status).json({ user: publicUser(user) });
  }

  router.post('/signup', async (req, res) => {
    const body = req.body ?? {};
    checkInvite(body.role, body.inviteCode);
    const user = await User.create(await accountFields(body, true));
    signIn(res, user, 201);
  });
  router.post('/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    const normalizedEmail = emailAddress(email);
    if (typeof password !== 'string' || Buffer.byteLength(password) > 72) fail(400, 'Enter a valid password.');
    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user || !await bcrypt.compare(password, user.passwordHash)) fail(401, 'Incorrect email or password.');
    signIn(res, user);
  });
  router.post('/logout', (req, res) => {
    res.clearCookie(session.name, session.options);
    res.json({ ok: true });
  });
  router.get('/me', auth, (req, res) => res.json(publicUser(req.user)));
  return router;
}

export const users = Router();
users.use(allow('admin'));

users.get('/', async (req, res) => res.json((await User.find().sort('name email')).map(publicUser)));
users.post('/', async (req, res) => {
  res.status(201).json(publicUser(await User.create(await accountFields(req.body ?? {}, true))));
});
users.patch('/:id', async (req, res) => {
  const userId = id(req.params.id);
  const fields = await accountFields(req.body ?? {}, false);
  if (req.user.id === userId.toLowerCase() && fields.role && fields.role !== 'admin') {
    fail(409, 'An administrator cannot remove their own admin role.');
  }
  const user = await User.findByIdAndUpdate(userId, { $set: fields }, { new: true, runValidators: true });
  if (!user) fail(404, 'User not found.');
  res.json(publicUser(user));
});
