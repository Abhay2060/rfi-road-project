export const layers = ['Embankment', 'Subgrade', 'GSB', 'WMM', 'DBM', 'BC'];
export const roles = {
  admin: 'Admin', contractor: 'Contractor', engineer: 'Engineer', 'project-manager': 'Project manager',
};
export const statuses = ['Draft', 'Submitted', 'Scheduled', 'Inspected', 'Approved', 'Rejected', 'Partly Approved'];

export function chainage(metres) {
  return Math.floor(metres / 1000) + '+' + String(metres % 1000).padStart(3, '0');
}

export function rangeLabel(range) {
  return chainage(range.startMetre) + ' to ' + chainage(range.endMetre);
}

export function parseChainage(input) {
  const value = input.trim();
  if (/^\d+$/.test(value)) return Number(value);
  if (/^\d+\+\d{3}$/.test(value)) {
    const [kilometres, metres] = value.split('+').map(Number);
    return kilometres * 1000 + metres;
  }
  throw new Error('Enter metres or a chainage such as 12+500.');
}

export function formatDate(value) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value));
}

export function Notice({ error, message }) {
  if (error) return <p role="alert" className="notice danger">{error}</p>;
  return message ? <p role="status" className="notice">{message}</p> : null;
}

export function Resource({ state, children }) {
  if (state.loading) return <p role="status" className="notice">Loading…</p>;
  if (state.error) return <Notice error={state.error} />;
  return state.data === undefined ? null : children(state.data);
}

export function Heading({ title, subtitle, action }) {
  return <div className="heading"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</div>;
}

export function PackageSelect({ packages, value, onChange, all = false, disabled = false }) {
  return <label>Package
    <select value={value} onChange={event => onChange(event.target.value)} disabled={disabled} required={!all}>
      <option value="">{all ? 'All packages' : 'Choose a package'}</option>
      {packages.map(pkg => <option key={pkg._id} value={pkg._id}>{pkg.code} · {pkg.name}</option>)}
    </select>
  </label>;
}

export function Status({ value }) {
  return <span className={'badge ' + value.toLowerCase().replaceAll(' ', '-')}>{value}</span>;
}

export function Empty({ children }) {
  return <p className="empty">{children}</p>;
}
