import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { request, useResource } from '../api.js';
import {
  Empty, Heading, Notice, PackageSelect, Resource, Status, chainage, formatDate, layers, parseChainage, rangeLabel, statuses,
} from '../components.jsx';

export function RfiList({ token, user }) {
  const [query, setQuery] = useSearchParams();
  const packages = useResource('/packages', token);
  const list = useResource('/rfis?' + query.toString(), token);
  function filter(key, value) {
    const next = new URLSearchParams(query);
    if (value) next.set(key, value);
    else next.delete(key);
    setQuery(next);
  }
  return <>
    <Heading title="Requests for inspection" subtitle="Track inspections and decisions by package, layer and chainage."
      action={user.role === 'contractor' && <Link className="button" to="/rfis/new">Raise RFI</Link>} />
    <section className="panel filters" aria-label="Filter RFIs">
      <Resource state={packages}>{data => <PackageSelect packages={data} value={query.get('packageId') || ''} all
        onChange={value => filter('packageId', value)} />}</Resource>
      <label>Layer<select value={query.get('layer') || ''} onChange={e => filter('layer', e.target.value)}>
        <option value="">All layers</option>{layers.map(layer => <option key={layer}>{layer}</option>)}
      </select></label>
      <label>Status<select value={query.get('status') || ''} onChange={e => filter('status', e.target.value)}>
        <option value="">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}
      </select></label>
    </section>
    <section className="panel"><Resource state={list}>{data => data.length ? <div className="table-wrap"><table>
      <thead><tr><th>RFI number</th><th>Layer</th><th>Chainage</th><th>Status</th></tr></thead>
      <tbody>{data.map(rfi => <tr key={rfi._id}><td><Link to={'/rfis/' + rfi._id}>{rfi.number}</Link></td>
        <td>{rfi.layer}</td><td>{rangeLabel(rfi)}</td><td><Status value={rfi.status} /></td></tr>)}</tbody>
    </table></div> : <Empty>No RFIs match these filters.</Empty>}</Resource></section>
  </>;
}

export function RfiForm({ token }) {
  const { id } = useParams();
  const existing = useResource(id ? '/rfis/' + id : null, token);
  const packages = useResource('/packages', token);
  return <>
    <Link className="back" to={id ? '/rfis/' + id : '/rfis'}>Back to {id ? 'RFI details' : 'RFIs'}</Link>
    <Heading title={id ? 'Edit RFI draft' : 'Raise an RFI'} subtitle="Use metres or road chainage, such as 12+500." />
    <Resource state={packages}>{data => id ?
      <Resource state={existing}>{rfi => rfi.status === 'Draft' ?
        <DraftForm key={id} rfi={rfi} packages={data} token={token} /> : <Notice error="Only a Draft can be edited." />}
      </Resource> : <DraftForm key="new" packages={data} token={token} />}</Resource>
  </>;
}

function DraftForm({ rfi, packages, token }) {
  const navigate = useNavigate();
  const [packageId, setPackageId] = useState(rfi?.packageId || '');
  const [layer, setLayer] = useState(rfi?.layer || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pkg = packages.find(item => item._id === packageId);
  const revision = Boolean(rfi?.revision);
  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const submit = event.nativeEvent.submitter?.value === 'submit';
    setBusy(true);
    setError('');
    let saved;
    try {
      saved = await request(rfi ? '/rfis/' + rfi._id : '/rfis', {
        method: rfi ? 'PATCH' : 'POST', token,
        body: {
          packageId, layer, remarks: form.get('remarks'),
          startMetre: revision ? rfi.startMetre : parseChainage(form.get('start')),
          endMetre: revision ? rfi.endMetre : parseChainage(form.get('end')),
        },
      });
      if (submit) await request('/rfis/' + saved._id + '/actions/submit', { method: 'POST', token });
      navigate('/rfis/' + saved._id, { replace: true });
    } catch (error) {
      if (saved) navigate('/rfis/' + saved._id, { replace: true, state: { error: error.message } });
      else setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  if (!packages.length) return <Empty>An administrator needs to add a road package before you can raise an RFI.</Empty>;
  return <form className="panel stack form-wide" onSubmit={save}>
    <Notice error={error} />
    <div className="field-row">
      <PackageSelect packages={packages} value={packageId} disabled={revision} onChange={value => {
        setPackageId(value);
        setLayer('');
      }} />
      <label>Layer<select value={layer} onChange={e => setLayer(e.target.value)} required disabled={revision || !pkg}>
        <option value="">Choose a layer</option>{pkg?.layers.map(item => <option key={item}>{item}</option>)}
      </select></label>
    </div>
    <div className="field-row">
      <label>Start chainage<input name="start" defaultValue={rfi && chainage(rfi.startMetre)} placeholder="12+000" readOnly={revision} required /></label>
      <label>End chainage<input name="end" defaultValue={rfi && chainage(rfi.endMetre)} placeholder="12+500" readOnly={revision} required /></label>
    </div>
    <label>Remarks<textarea name="remarks" defaultValue={rfi?.remarks} maxLength="2000" /></label>
    <div className="actions"><button disabled={busy} className="secondary" value="draft">Save draft</button>
      <button disabled={busy} value="submit">Save and submit</button></div>
  </form>;
}

export function RfiDetails({ token, user }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [version, setVersion] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const resource = useResource('/rfis/' + id, token, version);
  const contractor = user.role === 'contractor';
  const error = feedback?.id === id ? feedback.error : location.state?.error;
  async function act(path, body, revision = false) {
    setBusy(true);
    setFeedback({ id, error: '' });
    try {
      const result = await request('/rfis/' + id + path, { method: 'POST', token, body });
      if (revision) navigate('/rfis/' + result._id + '/edit');
      else setVersion(value => value + 1);
    } catch (error) {
      setFeedback({ id, error: error.message });
    } finally {
      setBusy(false);
    }
  }
  return <>
    <Link className="back" to="/rfis">Back to RFIs</Link>
    <Resource state={resource}>{rfi => <>
      <Heading title={rfi.number} subtitle={rfi.layer + ' · ' + rangeLabel(rfi)} action={<Status value={rfi.status} />} />
      <Notice error={error} />
      <div className="split">
        <section className="panel stack">
          <h2>Inspection record</h2>
          <dl>
            <dt>Contractor remarks</dt><dd>{rfi.remarks || 'None'}</dd>
            {rfi.schedule?.date && <><dt>Scheduled inspection (IST)</dt><dd>{formatDate(rfi.schedule.date)}</dd></>}
            {rfi.inspection?.at && <><dt>Inspected (IST)</dt><dd>{formatDate(rfi.inspection.at)} · {rfi.inspection.remarks}</dd></>}
            {rfi.decision?.at && <><dt>Decision (IST)</dt><dd>{formatDate(rfi.decision.at)} · {rfi.decision.remarks || rfi.status}</dd></>}
            {rfi.approvedRanges.length > 0 && <><dt>Approved stretches</dt>
              <dd>{rfi.approvedRanges.map(rangeLabel).join(', ')}</dd></>}
          </dl>
          {contractor && rfi.status === 'Draft' && <div className="actions">
            <Link className="button secondary" to={'/rfis/' + id + '/edit'}>Edit draft</Link>
            <button disabled={busy} onClick={() => act('/actions/submit')}>Submit RFI</button>
          </div>}
          {!contractor && ['Submitted', 'Scheduled', 'Inspected'].includes(rfi.status) &&
            <div><Link className="button" to={'/rfis/' + id + '/inspection'}>Open inspection</Link></div>}
          {rfi.rejectedRanges.length > 0 && <div>
            <h3>Rejected stretches</h3>
            <ul className="order-list">{rfi.rejectedRanges.map(range => <li key={range.startMetre}>
              <span>{rangeLabel(range)}</span>
              {contractor && <button className="secondary" disabled={busy} onClick={() => act('/revise', range, true)}>Create revision</button>}
            </li>)}</ul>
          </div>}
        </section>
        <section className="panel stack"><h2>Revision history</h2>
          <ul className="order-list">{rfi.history.map(record => <li key={record._id}>
            <Link to={'/rfis/' + record._id}>{record.number}</Link><Status value={record.status} />
          </li>)}</ul>
        </section>
      </div>
    </>}</Resource>
  </>;
}

export function InspectionPage({ token }) {
  const { id } = useParams();
  const resource = useResource('/rfis/' + id, token);
  return <>
    <Link className="back" to={'/rfis/' + id}>Back to RFI details</Link>
    <Resource state={resource}>{rfi => <>
      <Heading title="Inspection" subtitle={rfi.number + ' · ' + rangeLabel(rfi)} action={<Status value={rfi.status} />} />
      {['Submitted', 'Scheduled', 'Inspected'].includes(rfi.status) ?
        <InspectionForm key={rfi._id} rfi={rfi} token={token} /> : <Empty>No inspection action is available for this status.</Empty>}
    </>}</Resource>
  </>;
}

function InspectionForm({ rfi, token }) {
  const navigate = useNavigate();
  const [decision, setDecision] = useState('approve');
  const [ranges, setRanges] = useState([{ key: 0, start: '', end: '' }]);
  const [nextKey, setNextKey] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const step = { Submitted: 'schedule', Scheduled: 'inspect', Inspected: decision }[rfi.status];
  const title = { Submitted: 'Schedule inspection', Scheduled: 'Record inspection', Inspected: 'Record decision' }[rfi.status];
  function editRange(key, property, value) {
    setRanges(previous => previous.map(range => range.key === key ? { ...range, [property]: value } : range));
  }
  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const body = step === 'schedule' ? { date: form.get('date') + ':00+05:30' } : { remarks: form.get('remarks') };
      if (step === 'partlyApprove') {
        body.approvedRanges = ranges.map(range => ({
          startMetre: parseChainage(range.start), endMetre: parseChainage(range.end),
        }));
      }
      await request('/rfis/' + rfi._id + '/actions/' + step, { method: 'POST', token, body });
      navigate('/rfis/' + rfi._id, { replace: true });
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return <form className="panel stack form-wide" onSubmit={save}>
    <h2>{title}</h2><Notice error={error} />
    {step === 'schedule' ? <label>Inspection date and time (IST)<input name="date" type="datetime-local" required /></label> : <>
      {rfi.status === 'Inspected' && <label>Decision<select value={decision} onChange={e => setDecision(e.target.value)}>
        <option value="approve">Approve entire stretch</option><option value="reject">Reject</option><option value="partlyApprove">Partly approve</option>
      </select></label>}
      {step === 'partlyApprove' && <fieldset className="stack">
        <legend>Approved stretches</legend>
        {ranges.map(range => <div key={range.key} className="field-row">
          <label>Start chainage<input value={range.start} onChange={e => editRange(range.key, 'start', e.target.value)} required /></label>
          <label>End chainage<input value={range.end} onChange={e => editRange(range.key, 'end', e.target.value)} required /></label>
          {ranges.length > 1 && <button type="button" className="secondary" onClick={() => setRanges(previous => previous.filter(item => item.key !== range.key))}>Remove</button>}
        </div>)}
        <div><button type="button" className="secondary" onClick={() => {
          setRanges(previous => [...previous, { key: nextKey, start: '', end: '' }]);
          setNextKey(value => value + 1);
        }}>Add approved stretch</button></div>
      </fieldset>}
      <label>{{
        inspect: 'Inspection remarks', approve: 'Approval remarks (optional)', reject: 'Rejection reason', partlyApprove: 'Remarks for the unapproved work',
      }[step]}<textarea name="remarks" maxLength="2000" required={step !== 'approve'} /></label>
    </>}
    <div><button disabled={busy}>{busy ? 'Saving…' : title}</button></div>
  </form>;
}
