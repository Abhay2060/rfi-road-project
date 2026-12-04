import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { request, useResource } from '../api.js';
import { Empty, Heading, Notice, PackageSelect, Resource, chainage, rangeLabel } from '../components.jsx';

const metre = new Intl.NumberFormat('en-IN');
const percent = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const segmentNames = { approved: 'Approved', open: 'Open inspection', blocked: 'Blocked', unstarted: 'Eligible, unstarted' };

function currentMonth() {
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', month: '2-digit', year: 'numeric',
  }).formatToParts();
  return parts.find(part => part.type === 'year').value + '-' + parts.find(part => part.type === 'month').value;
}

function ReportPage({ token, title, subtitle, action, children }) {
  const [query, setQuery] = useSearchParams();
  const packages = useResource('/packages', token);
  const packageId = query.get('packageId') || packages.data?.[0]?._id || '';
  const month = query.get('month') || currentMonth();
  function change(key, value) {
    const next = new URLSearchParams(query);
    next.set(key, value);
    setQuery(next);
  }
  return <>
    <Heading title={title} subtitle={subtitle} action={action(packageId, month)} />
    <Resource state={packages}>{data => data.length ? <>
      <section className="panel filters" aria-label="Report filters">
        <PackageSelect packages={data} value={packageId} onChange={value => value && change('packageId', value)} />
        <label>Reporting month<input type="month" value={month} onChange={event => event.target.value && change('month', event.target.value)} required /></label>
      </section>
      {children(data.find(pkg => pkg._id === packageId), month)}
    </> : <Empty>No road packages have been set up.</Empty>}</Resource>
  </>;
}

export function MonthlyPlan({ token }) {
  return <ReportPage token={token} title="Monthly plan" subtitle="Set incremental targets in metres for each layer."
    action={(packageId, month) => <Link className="button secondary" to={'/dashboard?' + reportQuery(packageId, month)}>View dashboard</Link>}>
    {(pkg, month) => pkg ? <PlanEditor key={pkg._id + month} pkg={pkg} month={month} token={token} /> : <Empty>Select a valid package.</Empty>}
  </ReportPage>;
}

function reportQuery(packageId, month) {
  return new URLSearchParams({ packageId, month }).toString();
}

function PlanEditor({ pkg, month, token }) {
  const state = useResource('/plans?' + reportQuery(pkg._id, month), token);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault();
    const targets = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, Number(value)]));
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request('/plans', { method: 'PUT', token, body: { packageId: pkg._id, month, targets } });
      setMessage('Monthly targets saved.');
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return <Resource state={state}>{plans => <form className="panel stack form-wide" onSubmit={save}>
    <h2>Layer targets</h2>
    <Notice error={error} message={message} />
    <div className="target-grid">{pkg.layers.map(layer => <label key={layer}>{layer} (m)
      <input type="number" name={layer} min="0" max={pkg.endMetre - pkg.startMetre} step="1" required
        defaultValue={plans.find(plan => plan.layer === layer)?.plannedMetres ?? 0} /></label>)}</div>
    <div><button disabled={busy}>{busy ? 'Saving…' : 'Save monthly plan'}</button></div>
  </form>}</Resource>;
}

export function Dashboard({ token }) {
  return <ReportPage token={token} title="Package progress" subtitle="Compare monthly targets with chainage approved by the engineer."
    action={(packageId, month) => <Link className="button secondary" to={'/plans?' + reportQuery(packageId, month)}>Edit monthly plan</Link>}>
    {(pkg, month) => pkg ? <Report key={pkg._id + month} pkg={pkg} month={month} token={token} /> : <Empty>Select a valid package.</Empty>}
  </ReportPage>;
}

function Report({ pkg, month, token }) {
  const state = useResource('/progress?' + reportQuery(pkg._id, month), token);
  return <Resource state={state}>{data => <>
    <section className="panel"><h2>RFI status across the package</h2>
      <dl className="counts">{Object.entries(data.counts).map(([status, count]) =>
        <div key={status}><dt>{status}</dt><dd>{metre.format(count)}</dd></div>)}</dl>
    </section>
    <section className="panel stack">
      <div><h2>Monthly planned vs actual</h2><p className="muted">Lengths shown in metres. Completion uses approvals through the end of the selected month.</p></div>
      {data.layers.every(layer => layer.plannedMetres === null && layer.actualMetres === 0)
        ? <Empty>No targets or approvals for this month.</Empty> :
        <div className="chart" aria-label="Monthly planned and actual metres per layer">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.layers} margin={{ left: 4, right: 12, top: 10 }}>
              <CartesianGrid vertical={false} stroke="#dae4dd" />
              <XAxis dataKey="layer" tick={{ fill: '#344a41', fontSize: 12 }} />
              <YAxis allowDecimals={false} width={60} tickFormatter={value => metre.format(value)} />
              <Tooltip formatter={value => metre.format(value) + ' m'} />
              <Legend />
              <Bar name="Planned" dataKey="plannedMetres" fill="#87a5bb" radius={[3, 3, 0, 0]} />
              <Bar name="Actual" dataKey="actualMetres" fill="#17694c" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>}
      <div className="table-wrap"><table>
        <thead><tr><th>Layer</th><th>Plan (m)</th><th>Actual (m)</th><th>Variance (m)</th><th>Cumulative (m)</th><th>Completion</th><th>Plan achievement</th></tr></thead>
        <tbody>{data.layers.map(layer => <tr key={layer.layer}>
          <th scope="row">{layer.layer}</th>
          <td>{layer.plannedMetres === null ? '—' : metre.format(layer.plannedMetres)}</td>
          <td>{metre.format(layer.actualMetres)}</td>
          <td>{layer.varianceMetres > 0 ? '+' : ''}{metre.format(layer.varianceMetres)}</td>
          <td>{metre.format(layer.cumulativeMetres)}</td>
          <td>{percent.format(layer.completionPercent)}%</td>
          <td>{layer.achievementPercent === null ? 'N/A' : percent.format(layer.achievementPercent) + '%'}</td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <ChainageMap data={data} />
  </>}</Resource>;
}

function ChainageMap({ data }) {
  const [selected, setSelected] = useState('');
  const ticks = Array.from({ length: 5 }, (_, index) => data.startMetre + index * data.length / 4);
  return <section className="panel stack">
    <div><h2>Chainage by layer</h2><p className="muted">Current site conditions. Select a layer to inspect exact stretches.</p></div>
    <ul className="legend">{Object.entries(segmentNames).map(([type, label]) =>
      <li key={type}><span className={'swatch ' + type} />{label}</li>)}</ul>
    <div className="chainage-scroll"><div className="chainage-map">
      <div className="chainage-axis"><span />{ticks.map(tick => <span key={tick}>{chainage(tick)}</span>)}</div>
      {data.layers.map(({ layer, segments }) => <div className="chainage-row" key={layer}>
        <button type="button" className="text-button" aria-expanded={selected === layer}
          onClick={() => setSelected(selected === layer ? '' : layer)}>{layer}</button>
        <div className="track" aria-hidden="true">{segments.map(segment =>
          <span className={'segment ' + segment.type} key={segment.startMetre}
            title={segmentText(segment)}
            style={{ width: (segment.endMetre - segment.startMetre) / data.length * 100 + '%' }} />)}</div>
      </div>)}
    </div></div>
    {selected && <div className="segment-details">
      <h3>{selected} stretches</h3>
      <ul>{data.layers.find(item => item.layer === selected).segments.map(segment =>
        <li key={segment.startMetre}>{segmentText(segment)}</li>)}</ul>
    </div>}
  </section>;
}

function segmentText(segment) {
  const label = segment.lowerLayer ? 'Blocked by missing ' + segment.lowerLayer + ' approval' : segmentNames[segment.type];
  return label + ' · ' + rangeLabel(segment);
}
