import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { request } from './api.js';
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

function Login({ onLogin }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await request('/auth/login', { method: 'POST', body: Object.fromEntries(new FormData(event.currentTarget)) });
      onLogin(data);
    } catch (error) {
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
      <form className="panel stack" onSubmit={signIn}>
        <h2>Sign in</h2>
        <Notice error={error} />
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </section>
  </main>;
}

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('rfi-token'));
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(token));
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    if (!token || user) return;
    const controller = new AbortController();
    request('/auth/me', { token, signal: controller.signal }).then(
      setUser,
      error => {
        if (controller.signal.aborted) return;
        if (error.status === 401) {
          sessionStorage.removeItem('rfi-token');
          setToken(null);
        } else {
          setSessionError(error.message);
        }
      },
    ).finally(() => {
      if (!controller.signal.aborted) setChecking(false);
    });
    return () => controller.abort();
  }, [token, user]);

  function logout() {
    sessionStorage.removeItem('rfi-token');
    setToken(null);
    setUser(null);
    setSessionError('');
  }

  if (checking) return <main className="shell"><p role="status">Checking session…</p></main>;
  if (sessionError) return <main className="shell"><Heading title="Session unavailable" /><Notice error={sessionError} />
    <div className="actions"><button onClick={() => window.location.reload()}>Retry</button><button className="secondary" onClick={logout}>Sign out</button></div></main>;
  if (!user) return <Login onLogin={data => {
    sessionStorage.setItem('rfi-token', data.token);
    setUser(data.user);
    setToken(data.token);
  }} />;

  const links = nav[user.role];
  const home = links[0][0];
  const rfiAccess = ['contractor', 'engineer'].includes(user.role);
  const props = { token, user };

  return <>
    <header className="topbar"><div className="topbar-inner">
      <Link className="wordmark" to={home}><span aria-hidden="true">RFI</span> Road inspections</Link>
      <nav aria-label="Main navigation">{links.map(([path, label]) =>
        <NavLink end key={path} to={path}>{label}</NavLink>)}</nav>
      <div className="account"><div><strong>{user.name}</strong><small>{roles[user.role]}</small></div>
        <button className="sign-out" onClick={logout}>Sign out</button></div>
    </div></header>
    <main className="shell"><Suspense fallback={<p role="status" className="notice">Loading…</p>}><Routes>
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
