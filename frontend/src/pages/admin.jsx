import { useState } from 'react';
import { request, useResource } from '../api.js';
import { Empty, Heading, Notice, Resource, layers, roles } from '../components.jsx';

function useEditor(token, endpoint, initial) {
  const [version, setVersion] = useState(0);
  const [fields, setFields] = useState(initial);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const resource = useResource(endpoint, token, version);

  function edit(record) {
    setFields({ ...initial, ...record });
    setError('');
    setMessage('');
  }

  function update(name, value) {
    setFields(previous => ({ ...previous, [name]: value }));
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const { _id, ...body } = fields;
    if (_id && body.password === '') delete body.password;
    try {
      await request(endpoint + (_id ? '/' + _id : ''), {
        method: _id ? 'PATCH' : 'POST', body, token,
      });
      setFields(initial);
      setMessage(_id ? 'Changes saved.' : 'Record created.');
      setVersion(value => value + 1);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return { resource, fields, edit, update, save, error, message, busy };
}

export function UsersPage({ token }) {
  const editor = useEditor(token, '/users', { name: '', email: '', password: '', role: 'contractor' });
  const { fields, edit, update, save, busy, resource, error, message } = editor;
  return <>
    <Heading title="Users" subtitle="Manage project accounts and their roles." />
    <div className="split">
      <section className="panel"><h2>Project users</h2>
        <Resource state={resource}>{users => users.length ? <div className="table-wrap"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{users.map(user => <tr key={user._id}><td>{user.name}</td><td>{user.email}</td><td>{roles[user.role]}</td>
            <td><button className="secondary" onClick={() => edit(user)}>Edit</button></td></tr>)}</tbody>
        </table></div> : <Empty>No users yet.</Empty>}</Resource>
      </section>
      <form className="panel stack" onSubmit={save}>
        <h2>{fields._id ? 'Edit user' : 'Add user'}</h2>
        <Notice error={error} message={message} />
        <label>Name<input value={fields.name} onChange={e => update('name', e.target.value)} maxLength="120" required /></label>
        <label>Email<input type="email" value={fields.email} onChange={e => update('email', e.target.value)} required /></label>
        <label>Role<select value={fields.role} onChange={e => update('role', e.target.value)}>
          {Object.entries(roles).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>{fields._id ? 'New password (optional)' : 'Password'}<input type="password" minLength="8" maxLength="72" autoComplete="new-password"
          value={fields.password} onChange={e => update('password', e.target.value)} required={!fields._id} /></label>
        <div className="actions"><button disabled={busy}>{busy ? 'Saving…' : 'Save user'}</button>
          {fields._id && <button type="button" className="secondary" onClick={() => edit({})}>Cancel</button>}</div>
      </form>
    </div>
  </>;
}

export function PackagesPage({ token }) {
  const { fields, edit, update, save, busy, resource, error, message } =
    useEditor(token, '/packages', { code: '', name: '', layers });
  function move(index, offset) {
    const order = [...fields.layers];
    [order[index], order[index + offset]] = [order[index + offset], order[index]];
    update('layers', order);
  }
  return <>
    <Heading title="Packages & layers" subtitle="Every package covers local chainage 0+000 to 20+000." />
    <div className="split">
      <section className="panel"><h2>Road packages</h2>
        <Resource state={resource}>{records => records.length ? <div className="table-wrap"><table>
          <thead><tr><th>Code</th><th>Name</th><th>Construction order</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{records.map(pkg => <tr key={pkg._id}><td>{pkg.code}</td><td>{pkg.name}</td><td>{pkg.layers.join(' → ')}</td>
            <td><button className="secondary" onClick={() => edit(pkg)}>Edit</button></td></tr>)}</tbody>
        </table></div> : <Empty>No packages yet.</Empty>}</Resource>
      </section>
      <form className="panel stack" onSubmit={save}>
        <h2>{fields._id ? 'Edit package' : 'Add package'}</h2>
        <Notice error={error} message={message} />
        <label>Package code<input value={fields.code} onChange={e => update('code', e.target.value)} maxLength="16" required /></label>
        <label>Name<input value={fields.name} onChange={e => update('name', e.target.value)} maxLength="120" required /></label>
        <fieldset><legend>Layer order, bottom to top</legend>
          <ol className="order-list">{fields.layers.map((layer, index) => <li key={layer}>
            <span>{layer}</span><div className="actions">
              <button type="button" className="secondary" disabled={index === 0} onClick={() => move(index, -1)} aria-label={'Move ' + layer + ' up'}>Up</button>
              <button type="button" className="secondary" disabled={index === fields.layers.length - 1} onClick={() => move(index, 1)} aria-label={'Move ' + layer + ' down'}>Down</button>
            </div>
          </li>)}</ol>
        </fieldset>
        <div className="actions"><button disabled={busy}>{busy ? 'Saving…' : 'Save package'}</button>
          {fields._id && <button type="button" className="secondary" onClick={() => edit({})}>Cancel</button>}</div>
      </form>
    </div>
  </>;
}
