import { useState } from 'react';
import { appConfig, isProduction } from '../config.js';

function formatTime(value) {
  if (!value || value === 'unknown') return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function DeploymentInfo({ deployment }) {
  const [showHistory, setShowHistory] = useState(false);

  const rows = [
    ['Application', appConfig.name],
    ['Environment', isProduction ? 'Production' : 'Development'],
    ['Version', appConfig.version],
    ['Build number', appConfig.buildNumber],
    ['Git commit', appConfig.commit],
    ['Built at (UTC)', appConfig.builtAt],
    ['Served from', window.location.host],
    ['Target', deployment.target],
    ['Strategy', deployment.strategy],
    ['Replicas', deployment.replicas],
    ['Uptime', deployment.uptime],
    ['Started at', formatTime(deployment.startedAt)],
  ];

  return (
    <section className="panel" aria-labelledby="deploy-title" data-testid="deployment-info">
      <div className="panel-head">
        <div>
          <p className="panel-kicker">Release metadata</p>
          <h2 id="deploy-title">Deployment information</h2>
        </div>
      </div>

      <dl className="facts">
        {rows.map(([label, value]) => (
          <div className="fact" key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <div className="panel-actions">
        <button
          type="button"
          className="btn ghost"
          onClick={() => setShowHistory((current) => !current)}
          aria-expanded={showHistory}
          data-testid="toggle-history"
        >
          {showHistory ? 'Hide history' : 'Show history'}
        </button>
      </div>

      {showHistory && (
        <ol className="history-list">
          {deployment.history.length === 0 && <li className="muted">No deployment history available.</li>}
          {deployment.history.map((item) => (
            <li key={item.id} className="history-item" data-testid="history-item">
              <span className="history-version">v{item.version}</span>
              <span className="muted">build #{item.build} · {item.commit}</span>
              <span className="muted">{formatTime(item.time)}</span>
              <span className={`tag tag-${item.status}`}>{item.status}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
