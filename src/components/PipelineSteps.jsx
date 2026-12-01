import { useMemo, useState } from 'react';

function formatDuration(seconds) {
  if (seconds == null) return '—';
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString();
}

export default function PipelineSteps({ pipeline, state, error, onRefresh }) {
  const [filter, setFilter] = useState('all');
  const steps = pipeline.steps;
  const filters = useMemo(() => ['all', ...new Set(steps.map((step) => step.status))], [steps]);
  const visibleSteps = filter === 'all' ? steps : steps.filter((step) => step.status === filter);

  return (
    <section className="panel wide" aria-labelledby="pipeline-title">
      <div className="panel-head">
        <div>
          <p className="panel-kicker">CI/CD</p>
          <h2 id="pipeline-title">Release pipeline</h2>
        </div>
        <button type="button" className="btn ghost" onClick={onRefresh} data-testid="refresh-pipeline">
          Refresh
        </button>
      </div>

      {state === 'error' && <p className="alert" data-testid="pipeline-error">{error}</p>}

      <div className="filters" role="group" aria-label="Filter pipeline steps">
        {filters.map((option) => (
          <button
            key={option}
            type="button"
            className={`filter ${filter === option ? 'active' : ''}`}
            onClick={() => setFilter(option)}
            aria-pressed={filter === option}
            data-testid={`filter-${option}`}
          >
            {option === 'all' ? 'All' : option}
          </button>
        ))}
      </div>

      <p className="muted">
        Showing {visibleSteps.length} of {steps.length} steps
        {pipeline.updatedAt ? ` · updated ${formatTime(pipeline.updatedAt)}` : ''}
      </p>

      <ol className="steps">
        {visibleSteps.map((step) => (
          <li key={step.id} className="step" data-testid="pipeline-step">
            <div className="step-top">
              <strong>{step.name}</strong>
              <span className={`status-pill status-${step.status}`}>{step.status}</span>
            </div>
            <span className="step-description">{step.description}</span>
            <div className="step-meta">
              <span>{step.owner}</span>
              <span>{formatDuration(step.durationSec)}</span>
            </div>
          </li>
        ))}
      </ol>

      {visibleSteps.length === 0 && <p className="muted">No steps match this filter.</p>}
    </section>
  );
}
