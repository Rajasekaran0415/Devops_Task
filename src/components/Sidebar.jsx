const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', hint: 'Live signals' },
  { id: 'deployment', label: 'Deployment', hint: 'Release details' },
  { id: 'pipeline', label: 'Pipeline', hint: 'Build stages' },
  { id: 'health', label: 'Health', hint: 'Endpoint checks' },
];

export default function Sidebar({ active, onSelect, environment, buildNumber }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">D</span>
        <span className="brand-text">
          <strong>DeployOps</strong>
          <span>console</span>
        </span>
      </div>

      <nav className="nav" aria-label="Dashboard sections">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${active === item.id ? 'active' : ''}`}
            onClick={() => onSelect(item.id)}
            aria-current={active === item.id ? 'page' : undefined}
            data-testid={`nav-${item.id}`}
          >
            <span className="nav-label">{item.label}</span>
            <span className="nav-hint">{item.hint}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-foot">
        <span className="foot-label">Current build</span>
        <strong>{environment}</strong>
        <span>#{buildNumber}</span>
      </div>
    </aside>
  );
}
