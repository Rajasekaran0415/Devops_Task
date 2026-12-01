import { appConfig, isProduction } from '../config.js';

export default function Topbar({ theme, onToggleTheme, onRefresh, refreshing }) {
  const environment = isProduction ? 'Production' : 'Development';

  return (
    <header className="topbar">
      <div className="topbar-heading">
        <p className="kicker">Release operations</p>
        <h1>{appConfig.name}</h1>
      </div>

      <div className="topbar-actions">
        <span className={`env env-${isProduction ? 'production' : 'development'}`} data-testid="environment">
          {environment}
        </span>
        <span className="version" data-testid="version">v{appConfig.version}</span>
        <button
          type="button"
          className="control-btn"
          onClick={onRefresh}
          disabled={refreshing}
          data-testid="refresh-all"
        >
          {refreshing ? 'Refreshing…' : 'Refresh all'}
        </button>
        <button
          type="button"
          className="control-btn"
          onClick={onToggleTheme}
          aria-pressed={theme === 'light'}
          data-testid="theme-toggle"
        >
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
      </div>
    </header>
  );
}
