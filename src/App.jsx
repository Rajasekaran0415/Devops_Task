import { useState } from 'react';
import { appConfig, isProduction } from './config.js';
import DeploymentInfo from './components/DeploymentInfo.jsx';
import HealthPanel from './components/HealthPanel.jsx';
import PipelineSteps from './components/PipelineSteps.jsx';
import Sidebar from './components/Sidebar.jsx';
import StatusCards from './components/StatusCards.jsx';
import Topbar from './components/Topbar.jsx';
import { useDashboardData } from './hooks/useDashboardData.js';
import { useHealth } from './hooks/useHealth.js';
import { useTheme } from './hooks/useTheme.js';

export default function App() {
  const [view, setView] = useState('overview');
  const { theme, toggle } = useTheme();
  const { health, refresh: refreshHealth } = useHealth();
  const { data, state, error, refresh: refreshData } = useDashboardData();

  const environmentLabel = isProduction ? 'Production' : 'Development';
  const refreshAll = () => {
    refreshHealth();
    refreshData();
  };

  return (
    <div className="app-shell" data-theme={theme}>
      <Sidebar
        active={view}
        onSelect={setView}
        environment={environmentLabel}
        buildNumber={appConfig.buildNumber}
      />

      <div className="workspace">
        <Topbar
          theme={theme}
          onToggleTheme={toggle}
          onRefresh={refreshAll}
          refreshing={state === 'loading' || health.phase === 'checking'}
        />

        <main className="content">
          {state === 'error' && (
            <div className="banner" role="alert" data-testid="data-error">
              <span>{error}</span>
              <button type="button" className="btn small" onClick={refreshData}>Retry</button>
            </div>
          )}

          {view === 'overview' && (
            <div className="view" data-testid="view-overview">
              <div className="section-head">
                <div>
                  <p className="panel-kicker">Dashboard</p>
                  <h2>Release overview</h2>
                </div>
                <p className="muted">Live data from the health and dashboard endpoints.</p>
              </div>
              <StatusCards health={health} deployment={data.deployment} />
              <div className="grid two">
                <HealthPanel health={health} onRefresh={refreshHealth} />
                <DeploymentInfo deployment={data.deployment} />
              </div>
              <PipelineSteps
                pipeline={data.pipeline}
                state={state}
                error={error}
                onRefresh={refreshData}
              />
            </div>
          )}

          {view === 'deployment' && (
            <div className="view" data-testid="view-deployment">
              <div className="section-head">
                <div>
                  <p className="panel-kicker">Build artifacts</p>
                  <h2>Deployment</h2>
                </div>
                <p className="muted">Details injected at build time and read from /api/deployment.</p>
              </div>
              <div className="grid two">
                <DeploymentInfo deployment={data.deployment} />
                <StatusCards health={health} deployment={data.deployment} />
              </div>
            </div>
          )}

          {view === 'pipeline' && (
            <div className="view" data-testid="view-pipeline">
              <div className="section-head">
                <div>
                  <p className="panel-kicker">Automation</p>
                  <h2>Pipeline</h2>
                </div>
                <p className="muted">Stage status and timing read from /api/pipeline.</p>
              </div>
              <PipelineSteps
                pipeline={data.pipeline}
                state={state}
                error={error}
                onRefresh={refreshData}
              />
            </div>
          )}

          {view === 'health' && (
            <div className="view" data-testid="view-health">
              <div className="section-head">
                <div>
                  <p className="panel-kicker">Monitoring</p>
                  <h2>Health</h2>
                </div>
                <p className="muted">The probe refreshes every 30 seconds.</p>
              </div>
              <div className="grid two">
                <HealthPanel health={health} onRefresh={refreshHealth} />
                <StatusCards health={health} deployment={data.deployment} />
              </div>
            </div>
          )}
        </main>

        <footer className="footer">
          Endpoints: <code>/health</code> <code>/api/deployment</code> <code>/api/pipeline</code>
        </footer>
      </div>
    </div>
  );
}
