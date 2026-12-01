import { appConfig } from '../config.js';

const LABELS = {
  checking: 'Checking…',
  healthy: 'Healthy',
  unhealthy: 'Unhealthy',
};

export default function HealthPanel({ health, onRefresh }) {
  const label = LABELS[health.phase] || LABELS.checking;
  const history = health.history || [];

  return (
    <section className="panel" aria-labelledby="health-title">
      <div className="panel-head">
        <div>
          <p className="panel-kicker">Live probe</p>
          <h2 id="health-title">Service health</h2>
        </div>
        <span className={`status-pill status-${health.phase}`} role="status" data-testid="health-status">
          <span className="dot" aria-hidden="true" />
          {label}
        </span>
      </div>

      <div className="metrics">
        <div>
          <span className="metric-label">Service</span>
          <strong>{health.service || 'unknown'}</strong>
        </div>
        <div>
          <span className="metric-label">Latency</span>
          <strong>{health.latencyMs == null ? '—' : `${health.latencyMs} ms`}</strong>
        </div>
        <div>
          <span className="metric-label">Last check</span>
          <strong>{health.checkedAt ? new Date(health.checkedAt).toLocaleTimeString() : 'not yet'}</strong>
        </div>
      </div>

      {history.length > 0 && (
        <div className="history-bars" aria-label="Recent health checks">
          {history.map((entry, index) => (
            <span
              key={`${index}-${entry.ok}`}
              className={`bar ${entry.ok ? 'bar-ok' : 'bar-bad'}`}
              title={entry.ok ? `${entry.latencyMs} ms` : 'failed'}
            />
          ))}
        </div>
      )}

      {health.phase === 'unhealthy' && (
        <p className="alert" data-testid="health-error">
          {health.message}. Check that the container is running: <code>docker ps</code>.
        </p>
      )}

      <div className="panel-actions">
        <p className="muted">Probe: <code>{appConfig.healthUrl}</code></p>
        <button
          type="button"
          className="btn"
          onClick={onRefresh}
          disabled={health.phase === 'checking'}
          data-testid="refresh-health"
        >
          {health.phase === 'checking' ? 'Checking…' : 'Check again'}
        </button>
      </div>
    </section>
  );
}
