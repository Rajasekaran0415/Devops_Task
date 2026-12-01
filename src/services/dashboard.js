export const dashboardEndpoints = {
  deployment: '/api/deployment',
  pipeline: '/api/pipeline',
};

export const fallbackDeployment = {
  target: 'nginx:alpine container',
  strategy: 'rolling restart',
  replicas: 1,
  uptime: 'unknown',
  startedAt: 'unknown',
  history: [],
};

export const fallbackPipeline = {
  updatedAt: '',
  steps: [],
};

const PIPELINE_STATUSES = ['passed', 'running', 'queued', 'failed', 'skipped'];

function normalizeStatus(value) {
  const status = String(value || 'queued').toLowerCase();
  return PIPELINE_STATUSES.includes(status) ? status : 'queued';
}

async function fetchJson(url, signal) {
  const response = await fetch(url, { cache: 'no-store', signal });
  if (!response.ok) {
    throw new Error(`${url} answered HTTP ${response.status}`);
  }
  return response.json();
}

export async function getDeployment(signal) {
  const body = await fetchJson(dashboardEndpoints.deployment, signal);
  const source = body && typeof body === 'object' ? body : {};
  const history = Array.isArray(source.history) ? source.history : [];

  return {
    target: source.target || fallbackDeployment.target,
    strategy: source.strategy || fallbackDeployment.strategy,
    replicas: Number.isFinite(Number(source.replicas)) ? Number(source.replicas) : fallbackDeployment.replicas,
    uptime: source.uptime || fallbackDeployment.uptime,
    startedAt: source.startedAt || fallbackDeployment.startedAt,
    history: history.map((item, index) => ({
      id: item.id || `release-${index}`,
      version: item.version || 'unknown',
      build: item.build || 'unknown',
      commit: item.commit || 'unknown',
      time: item.time || 'unknown',
      status: item.status || 'success',
    })),
  };
}

export async function getPipeline(signal) {
  const body = await fetchJson(dashboardEndpoints.pipeline, signal);
  const source = body && !Array.isArray(body) && typeof body === 'object' ? body : {};
  const steps = Array.isArray(body) ? body : Array.isArray(source.steps) ? source.steps : [];

  return {
    updatedAt: source.updatedAt || '',
    steps: steps.map((step, index) => {
      const raw = step && typeof step === 'object' ? step : {};
      const duration = raw.durationSec == null ? null : Number(raw.durationSec);
      return {
        id: raw.id || `${raw.name || 'step'}-${index}`,
        name: raw.name || `Step ${index + 1}`,
        description: raw.description || '',
        status: normalizeStatus(raw.status),
        durationSec: Number.isFinite(duration) && duration >= 0 ? duration : null,
        owner: raw.owner || 'unknown',
      };
    }),
  };
}
