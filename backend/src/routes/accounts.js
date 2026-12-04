import { Router } from 'express';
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

export function authRoutes(secret, auth) {
  const router = Router();
  router.post('/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    const normalizedEmail = emailAddress(email);
    if (typeof password !== 'string' || Buffer.byteLength(password) > 72) fail(400, 'Enter a valid password.');
    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user || !await bcrypt.compare(password, user.passwordHash)) fail(401, 'Incorrect email or password.');
    const token = jwt.sign({}, secret, { subject: String(user._id), expiresIn: '8h', algorithm: 'HS256' });
    res.json({ user: publicUser(user), token });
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
