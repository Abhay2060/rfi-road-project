import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import supertest from 'supertest';
import { createApp } from '../src/app.js';
import { connect } from '../src/db.js';
import { User, layers } from '../src/models.js';
import { monthOf } from '../src/utils/reporting.js';

const secret = 'local-test-secret-at-least-32-characters';
const api = supertest(createApp({ secret }));
const dbName = 'rfi_test_' + randomUUID().replaceAll('-', '');
const uri = 'mongodb://127.0.0.1:27017/' + dbName;
const password = 'TestAccount2026!';
const users = {};
const span = (startMetre, endMetre) => ({ startMetre, endMetre });
const localOrigin = 'http://localhost:5173';

before(async () => {
  await connect(uri);
  const passwordHash = await bcrypt.hash(password, 4);
  await User.create([
    { name: 'Admin', email: 'admin@rfi.test', role: 'admin', passwordHash },
    { name: 'Contractor', email: 'contractor@rfi.test', role: 'contractor', passwordHash },
    { name: 'Other', email: 'other@rfi.test', role: 'contractor', passwordHash },
    { name: 'Engineer', email: 'engineer@rfi.test', role: 'engineer', passwordHash },
    { name: 'Manager', email: 'manager@rfi.test', role: 'project-manager', passwordHash },
  ]);
  for (const name of ['admin', 'contractor', 'other', 'engineer', 'manager']) {
    const response = await api.post('/api/auth/login').send({ email: name + '@rfi.test', password }).expect(200);
    assert.equal(response.body.user.passwordHash, undefined);
    assert.equal(response.body.token, undefined);
    users[name] = response.headers['set-cookie'][0].split(';')[0];
  }
});

after(async () => {
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});

function call(user, method, url, body) {
  const request = api[method]('/api' + url).set('Cookie', users[user]).set('Origin', localOrigin);
  return body === undefined ? request : request.send(body);
}

async function createPackage(code) {
  return (await call('admin', 'post', '/packages', { code, name: code }).expect(201)).body;
}

async function draft(pkg, layer, start, end) {
  return (await call('contractor', 'post', '/rfis', {
    packageId: pkg._id, layer, ...span(start, end), remarks: 'Inspection request',
  }).expect(201)).body;
}

function act(rfi, action, user = 'engineer', input) {
  return call(user, 'post', '/rfis/' + rfi._id + '/actions/' + action, input);
}

async function inspect(rfi) {
  await act(rfi, 'schedule', 'engineer', { date: '2026-12-05T09:00:00+05:30' }).expect(200);
  await act(rfi, 'inspect', 'engineer', { remarks: 'Site inspected' }).expect(200);
}

async function approveDraft(rfi) {
  await act(rfi, 'submit', 'contractor').expect(200);
  await inspect(rfi);
  return (await act(rfi, 'approve').expect(200)).body;
}

test('M01–M02 authenticate, authorize and configure fixed-length packages', async () => {
  await api.get('/api/packages').expect(401);
  await api.post('/api/auth/login').send({ email: 'admin@rfi.test', password: 'incorrect' }).expect(401);
  for (const role of Object.keys(users)) await call(role, 'get', '/auth/me').expect(200);
  await call('engineer', 'post', '/packages', { name: 'Forbidden', code: 'BAD' }).expect(403);
  await call('engineer', 'get', '/users').expect(403);
  const newUser = await call('admin', 'post', '/users', {
    name: 'New engineer', email: 'new@rfi.test', password, role: 'engineer',
  }).expect(201);
  assert.equal(newUser.body.passwordHash, undefined);
  await call('admin', 'patch', '/users/' + newUser.body._id, { role: 'contractor' }).expect(200);
  const pkg = await createPackage('SETUP');
  const order = [...layers].reverse();
  const updated = await call('admin', 'patch', '/packages/' + pkg._id, { layers: order }).expect(200);
  assert.deepEqual(updated.body.layers, order);
  await call('admin', 'patch', '/packages/' + pkg._id, { endMetre: 21000 }).expect(400);
  await draft(pkg, 'BC', 0, 500);
  await call('admin', 'patch', '/packages/' + pkg._id, { layers }).expect(409);
});

test('Vercel entry serves the API and reports missing database configuration', async t => {
  const previous = {
    JWT_SECRET: process.env.JWT_SECRET, MONGO_URI: process.env.MONGO_URI, CLIENT_URL: process.env.CLIENT_URL,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.JWT_SECRET = secret;
  const origin = 'https://rfi-frontend.example.test';
  process.env.CLIENT_URL = origin + '/';
  delete process.env.MONGO_URI;
  const { default: hostedApp } = await import('../src/app.js?hosted-test');
  const runtime = supertest(hostedApp);
  await runtime.options('/api/auth/login')
    .set('Origin', origin)
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'content-type')
    .expect(204)
    .expect('Access-Control-Allow-Origin', origin)
    .expect('Access-Control-Allow-Credentials', 'true');
  await runtime.get('/api/health')
    .set('Origin', origin)
    .expect('Access-Control-Allow-Origin', origin)
    .expect(503, { message: 'The RFI API could not start. Check the backend runtime logs.' });
  process.env.MONGO_URI = uri;
  await runtime.get('/api/health').expect(200, { status: 'ok' });
  await runtime.get('/api/auth/me').expect(401);
  const login = await runtime.post('/api/auth/login').set('Origin', origin)
    .send({ email: 'admin@rfi.test', password }).expect(200);
  const cookie = login.headers['set-cookie'][0];
  assert.match(cookie, /^__Host-rfi_session=/);
  assert.match(cookie, /; Secure/);
  assert.match(cookie, /; HttpOnly/);
  await runtime.get('/api/auth/me').set('Cookie', cookie.split(';')[0]).expect(200);
});

test('signup requires a distinct role invite, and cookie sessions support protected requests and logout', async t => {
  const invites = {
    admin: 'SIGNUP_ADMIN_CODE', contractor: 'SIGNUP_CONTRACTOR_CODE',
    engineer: 'SIGNUP_ENGINEER_CODE', 'project-manager': 'SIGNUP_MANAGER_CODE',
  };
  const saved = Object.fromEntries(Object.values(invites).map(name => [name, process.env[name]]));
  t.after(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  for (const name of Object.values(invites)) process.env[name] = randomUUID();
  const body = { name: 'New signup', email: 'new-signup@rfi.test', password, role: 'admin' };
  await api.post('/api/auth/signup').set('Origin', localOrigin)
    .send({ ...body, inviteCode: process.env.SIGNUP_CONTRACTOR_CODE }).expect(403);

  for (const [role, variable] of Object.entries(invites)) {
    const agent = supertest.agent(createApp({ secret }));
    const result = await agent.post('/api/auth/signup').set('Origin', localOrigin)
      .send({ ...body, email: role + '-signup@rfi.test', role, inviteCode: process.env[variable] }).expect(201);
    assert.equal(result.body.user.role, role);
    assert.equal(result.body.token, undefined);
    assert.match(result.headers['set-cookie'][0], /; HttpOnly; SameSite=Lax/);
    await agent.get('/api/auth/me').expect(200);
    await agent.get('/api/users').expect(role === 'admin' ? 200 : 403);
    await agent.post('/api/auth/logout').set('Origin', 'https://untrusted.example.test').expect(403);
    await agent.post('/api/auth/logout').set('Origin', localOrigin).expect(200);
    await agent.get('/api/auth/me').expect(401);
  }

  await api.post('/api/auth/signup').set('Origin', localOrigin)
    .send({ ...body, email: 'admin-signup@rfi.test', inviteCode: process.env.SIGNUP_ADMIN_CODE }).expect(409);
});

test('M03–M06 enforce ownership, ordered transitions, chainage and revision history', async () => {
  const pkg = await createPackage('FLOW');
  const separate = await createPackage('OTHER');
  const embed = await draft(pkg, 'Embankment', 0, 500);
  const sub = await draft(pkg, 'Subgrade', 0, 1000);
  assert.equal(embed.number, 'FLOW/Embankment/0001');
  await call('contractor', 'post', '/rfis', { packageId: pkg._id, layer: 'GSB', ...span(0, 20001) }).expect(400);
  await call('other', 'get', '/rfis/' + embed._id).expect(403);
  await call('other', 'patch', '/rfis/' + embed._id, { remarks: 'unauthorized' }).expect(403);
  await call('contractor', 'patch', '/rfis/' + embed._id, { status: 'Approved' }).expect(409);
  assert.deepEqual((await call('other', 'get', '/rfis').expect(200)).body, []);
  await act(embed, 'approve').expect(409);
  await act(embed, 'submit', 'engineer').expect(403);
  await act(embed, 'submit', 'admin').expect(403);

  await approveDraft(embed);
  const gap = (await act(sub, 'submit', 'contractor').expect(409)).body;
  assert.equal(gap.message, 'Embankment not approved on 0+500 to 1+000');
  assert.deepEqual(gap.missingRanges, [span(500, 1000)]);
  assert.equal((await call('contractor', 'get', '/rfis/' + sub._id).expect(200)).body.status, 'Draft');
  await approveDraft(await draft(pkg, 'Embankment', 500, 1000));
  const overlapping = await draft(pkg, 'Embankment', 100, 200);
  await act(overlapping, 'submit', 'contractor').expect(409);
  await act(await draft(separate, 'Embankment', 100, 200), 'submit', 'contractor').expect(200);

  await act(sub, 'submit', 'contractor').expect(200);
  await call('contractor', 'patch', '/rfis/' + sub._id, { status: 'Approved' }).expect(409);
  await inspect(sub);
  await act(sub, 'partlyApprove', 'engineer', {
    approvedRanges: [span(100, 350), span(300, 450)], remarks: 'Invalid overlap',
  }).expect(400);
  await act(sub, 'partlyApprove', 'engineer', {
    approvedRanges: [span(350, 500)], remarks: 'Rework on either side',
  }).expect(200);
  await act(sub, 'approve').expect(409);
  const gsb = await draft(pkg, 'GSB', 0, 1000);
  const multiple = (await act(gsb, 'submit', 'contractor').expect(409)).body;
  assert.deepEqual(multiple.missingRanges, [span(0, 350), span(500, 1000)]);

  const revisionPath = '/rfis/' + sub._id + '/revise';
  await call('contractor', 'post', revisionPath, span(350, 500)).expect(400);
  const first = (await call('contractor', 'post', revisionPath, span(0, 350)).expect(201)).body;
  assert.equal(first.number, sub.number + '/R1');
  await call('contractor', 'post', revisionPath, span(0, 350)).expect(409);
  const second = (await call('contractor', 'post', revisionPath, span(500, 1000)).expect(201)).body;
  assert.equal(second.number, sub.number + '/R2');
  await approveDraft(first);
  await act(second, 'submit', 'contractor').expect(200);
  await inspect(second);
  await act(second, 'reject', 'engineer', { remarks: 'Compaction required' }).expect(200);
  const third = (await call('contractor', 'post', '/rfis/' + second._id + '/revise').expect(201)).body;
  assert.equal(third.number, sub.number + '/R3');
  assert.equal(third.sourceId, second._id);
  await approveDraft(third);
  await act(gsb, 'submit', 'contractor').expect(200);
  const history = (await call('contractor', 'get', '/rfis/' + sub._id).expect(200)).body.history;
  assert.deepEqual(history.map(item => item.status), ['Partly Approved', 'Approved', 'Rejected', 'Approved']);

  const firstOpen = await draft(pkg, 'Embankment', 1000, 1400);
  const secondOpen = await draft(pkg, 'Embankment', 1250, 1500);
  const competing = await Promise.all([act(firstOpen, 'submit', 'contractor'), act(secondOpen, 'submit', 'contractor')]);
  assert.deepEqual(competing.map(response => response.status).sort(), [200, 409]);
});

test('M07–M08 keep plans separate from approvals and report exact blocked intervals', async () => {
  const pkg = await createPackage('REPORT');
  const approved = await approveDraft(await draft(pkg, 'Embankment', 0, 1000));
  const month = monthOf(new Date(approved.decision.at));
  const rfi = await draft(pkg, 'Subgrade', 0, 1000);
  await act(rfi, 'submit', 'contractor').expect(200);
  await inspect(rfi);
  await act(rfi, 'partlyApprove', 'engineer', { remarks: 'Rework required', approvedRanges: [span(0, 400)] }).expect(200);
  const targets = Object.fromEntries(layers.map(layer => [layer, 0]));
  targets.Subgrade = 500;
  await call('manager', 'put', '/plans', { packageId: pkg._id, month, targets }).expect(200);
  await call('manager', 'put', '/plans', {
    packageId: pkg._id, month: '2035-01', targets: { ...targets, Subgrade: 20000 },
  }).expect(409);
  const path = '/progress?' + new URLSearchParams({ packageId: pkg._id, month });
  await call('admin', 'get', path).expect(403);
  const report = (await call('manager', 'get', path).expect(200)).body;
  assert.equal(report.counts['Partly Approved'], 1);
  const sub = report.layers.find(item => item.layer === 'Subgrade');
  assert.equal(sub.actualMetres, 400);
  assert.equal(sub.varianceMetres, -100);
  assert.equal(sub.completionPercent, 2);
  assert.equal(sub.achievementPercent, 80);
  const gsb = report.layers.find(item => item.layer === 'GSB');
  assert.deepEqual(gsb.segments, [
    { ...span(0, 400), type: 'unstarted' },
    { ...span(400, 20000), type: 'blocked', lowerLayer: 'Subgrade' },
  ]);
});
