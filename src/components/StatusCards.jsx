import { appConfig } from '../config.js';

export default function StatusCards({ health, deployment }) {
  const appState = health.phase === 'healthy'
    ? 'Running'
    : health.phase === 'checking'
      ? 'Checking'
      : 'Needs attention';

  return (
    <div className="card-row">
      <article className="stat-card">
        <p className="stat-label">Application</p>
        <p className="stat-value" data-testid="app-status">{appState}</p>
        <p className="stat-note">Static React build on Nginx</p>
      </article>
      <article className="stat-card">
        <p className="stat-label">Availability</p>
        <p className="stat-value">{deployment.uptime}</p>
        <p className="stat-note">{deployment.replicas} replica(s) · {deployment.strategy}</p>
      </article>
      <article className="stat-card">
        <p className="stat-label">Endpoint latency</p>
        <p className="stat-value" data-testid="latency">
          {health.latencyMs == null ? '—' : `${health.latencyMs} ms`}
        </p>
        <p className="stat-note">{appConfig.healthUrl}</p>
      </article>
    </div>
  );
}
