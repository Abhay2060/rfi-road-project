import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { openSession, request, sessionLostEvent } from './api.js';
import { Heading, Notice, roles } from './components.jsx';
import { PackagesPage, UsersPage } from './pages/admin.jsx';
import { InspectionPage, RfiDetails, RfiForm, RfiList } from './pages/rfi.jsx';
import './style.css';

const Dashboard = lazy(() => import('./pages/reports.jsx').then(module => ({ default: module.Dashboard })));
const MonthlyPlan = lazy(() => import('./pages/reports.jsx').then(module => ({ default: module.MonthlyPlan })));

const nav = {
  admin: [['/users', 'Users'], ['/packages', 'Packages & layers']],
  contractor: [['/rfis', 'RFIs'], ['/rfis/new', 'Raise RFI']],
  engineer: [['/rfis', 'RFIs']],
  'project-manager': [['/dashboard', 'Dashboard'], ['/plans', 'Monthly plan']],
};

function Login({ onLogin, message }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      onLogin(await openSession(signup, body));
    } catch (error) {
      if (error.accountCreated) setSignup(false);
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="login">
    <section className="login-intro">
      <Link className="wordmark" to="/"><span aria-hidden="true">RFI</span> Road inspections</Link>
      <h1>Road works.<br />Measured by approval.</h1>
      <p>Raise inspections, record decisions and track progress across each road layer.</p>
    </section>
    <section className="login-form">
      <form className="panel stack" key={signup ? 'signup' : 'login'} onSubmit={signIn}>
        <h2>{signup ? 'Create an account' : 'Sign in'}</h2>
        <Notice error={error} message={message} />
        {signup && <label>Name<input name="name" autoComplete="name" maxLength="120" required /></label>}
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password"
          autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 8 : undefined} required /></label>
        {signup && <>
          <label>Role<select name="role" defaultValue="contractor">
            {Object.entries(roles).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
          </select></label>
          <label>Role invite code<input name="inviteCode" type="password" autoComplete="off" maxLength="256" required /></label>
        </>}
        <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button>
        <button className="secondary" type="button" disabled={busy} onClick={() => {
          setError('');
          setSignup(current => !current);
        }}>{signup ? 'Back to sign in' : 'Create an account'}</button>
      </form>
    </section>
  </main>;
}

function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [sessionMessage, setSessionMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    function sessionLost() {
      setUser(null);
      setSessionMessage('Your session is unavailable. Sign in again to continue.');
    }
    window.addEventListener(sessionLostEvent, sessionLost);
    request('/auth/me', { signal: controller.signal }).then(
      setUser,
      error => {
        if (!controller.signal.aborted && error.status !== 401) setSessionError(error.message);
      },
    ).finally(() => {
      if (!controller.signal.aborted) setChecking(false);
    });
    return () => {
      controller.abort();
      window.removeEventListener(sessionLostEvent, sessionLost);
    };
  }, []);

  async function logout() {
    setSigningOut(true);
    setLogoutError('');
    try {
      await request('/auth/logout', { method: 'POST' });
      setUser(null);
    } catch (error) {
      setLogoutError(error.message);
    } finally {
      setSigningOut(false);
    }
  }

  if (checking) return <main className="shell"><p role="status">Checking session…</p></main>;
  if (sessionError) return <main className="shell"><Heading title="Session unavailable" /><Notice error={sessionError} />
    <div className="actions"><button onClick={() => window.location.reload()}>Retry</button></div></main>;
  if (!user) return <Login message={sessionMessage} onLogin={account => {
    setSessionMessage('');
    setUser(account);
  }} />;

  const links = nav[user.role];
  const home = links[0][0];
  const rfiAccess = ['contractor', 'engineer'].includes(user.role);
  const props = { user };

  return <>
    <header className="topbar"><div className="topbar-inner">
      <Link className="wordmark" to={home}><span aria-hidden="true">RFI</span> Road inspections</Link>
      <nav aria-label="Main navigation">{links.map(([path, label]) =>
        <NavLink end key={path} to={path}>{label}</NavLink>)}</nav>
      <div className="account"><div><strong>{user.name}</strong><small>{roles[user.role]}</small></div>
        <button className="sign-out" disabled={signingOut} onClick={logout}>Sign out</button></div>
    </div></header>
    <main className="shell"><Notice error={logoutError} /><Suspense fallback={<p role="status" className="notice">Loading…</p>}><Routes>
      {user.role === 'admin' && <>
        <Route path="/users" element={<UsersPage {...props} />} />
        <Route path="/packages" element={<PackagesPage {...props} />} />
      </>}
      {rfiAccess && <>
        <Route path="/rfis" element={<RfiList {...props} />} />
        <Route path="/rfis/:id" element={<RfiDetails {...props} />} />
      </>}
      {user.role === 'contractor' && <>
        <Route path="/rfis/new" element={<RfiForm {...props} />} />
        <Route path="/rfis/:id/edit" element={<RfiForm {...props} />} />
      </>}
      {user.role === 'engineer' && <Route path="/rfis/:id/inspection" element={<InspectionPage {...props} />} />}
      {user.role === 'project-manager' && <>
        <Route path="/dashboard" element={<Dashboard {...props} />} />
        <Route path="/plans" element={<MonthlyPlan {...props} />} />
      </>}
      <Route path="*" element={<Navigate replace to={home} />} />
    </Routes></Suspense></main>
  </>;
}

createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>);
