import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App.jsx';

const originalFetch = globalThis.fetch;

const defaultDeployment = {
  target: 'nginx:alpine container',
  strategy: 'rolling restart',
  replicas: 1,
  uptime: '3d 04h',
  startedAt: '2026-11-28T09:14:00Z',
  history: [
    { id: 'release-42', version: '1.4.2', build: '42', commit: '9f3c1ab', time: '2026-11-28T09:14:00Z', status: 'success' },
    { id: 'release-41', version: '1.4.1', build: '41', commit: '2c7b8de', time: '2026-11-25T16:42:00Z', status: 'success' },
  ],
};

const defaultPipeline = {
  updatedAt: '2026-11-28T09:20:00Z',
  steps: [
    { id: 'checkout', name: 'Checkout', description: 'Pull the branch', status: 'passed', durationSec: 4, owner: 'jenkins' },
    { id: 'build', name: 'Build', description: 'Create static files', status: 'running', durationSec: 12, owner: 'vite' },
    { id: 'deploy', name: 'Deploy', description: 'Restart container', status: 'queued', durationSec: null, owner: 'jenkins' },
  ],
};

function response(body, options = {}) {
  return { ok: options.ok ?? true, status: options.status ?? 200, json: async () => body };
}

function resolve(value) {
  return typeof value === 'function' ? value() : value;
}

function mockFetch({ health, deployment, pipeline } = {}) {
  globalThis.fetch = vi.fn(async (url) => {
    const target = String(url);
    if (target.includes('/health')) {
      return resolve(health ?? response({ status: 'ok', service: 'devops-dashboard' }));
    }
    if (target.includes('/api/deployment')) {
      return resolve(deployment ?? response(defaultDeployment));
    }
    if (target.includes('/api/pipeline')) {
      return resolve(pipeline ?? response(defaultPipeline));
    }
    throw new Error(`Unexpected fetch: ${target}`);
  });
  return globalThis.fetch;
}

beforeEach(() => {
  try {
    window.localStorage.clear();
  } catch {
    return;
  }
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('DevOps Deployment Dashboard', () => {
  it('renders the dark shell, title, environment, version and navigation', async () => {
    mockFetch();
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('health-status')).toHaveTextContent('Healthy'));
    await waitFor(() => expect(screen.getAllByTestId('pipeline-step')).toHaveLength(3));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/DevOps Deployment Dashboard/i);
    expect(screen.getByTestId('environment')).toBeInTheDocument();
    expect(screen.getByTestId('version')).toHaveTextContent(/^v/);
    expect(document.querySelector('.app-shell')).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByTestId('view-overview')).toBeInTheDocument();
    ['overview', 'deployment', 'pipeline', 'health'].forEach((id) => {
      expect(screen.getByTestId(`nav-${id}`)).toBeInTheDocument();
    });
  });

  it('shows Healthy and running status when /health answers ok', async () => {
    mockFetch();
    render(<App />);

    await waitFor(() => expect(screen.getByTestId('health-status')).toHaveTextContent('Healthy'));
    expect(screen.getByTestId('app-status')).toHaveTextContent('Running');
    expect(screen.getByTestId('latency')).toHaveTextContent(/ms/);
  });

  it('shows Unhealthy when /health fails', async () => {
    mockFetch({ health: response({}, { ok: false, status: 502 }) });
    render(<App />);

    await waitFor(() => expect(screen.getByTestId('health-status')).toHaveTextContent('Unhealthy'));
    expect(screen.getByTestId('health-error')).toHaveTextContent('HTTP 502');
    expect(screen.getByTestId('app-status')).toHaveTextContent('Needs attention');
  });

  it('navigates to the pipeline view and filters stages', async () => {
    mockFetch();
    render(<App />);
    await waitFor(() => expect(screen.getAllByTestId('pipeline-step')).toHaveLength(3));

    fireEvent.click(screen.getByTestId('nav-pipeline'));
    expect(screen.getByTestId('view-pipeline')).toBeInTheDocument();
    expect(screen.getAllByTestId('pipeline-step')).toHaveLength(3);

    fireEvent.click(screen.getByTestId('filter-running'));
    expect(screen.getAllByTestId('pipeline-step')).toHaveLength(1);
    expect(screen.getByText('Build')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('filter-all'));
    expect(screen.getAllByTestId('pipeline-step')).toHaveLength(3);
  });

  it('toggles between dark and light themes', async () => {
    mockFetch();
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('health-status')).toHaveTextContent('Healthy'));
    await waitFor(() => expect(screen.getAllByTestId('pipeline-step')).toHaveLength(3));

    const shell = document.querySelector('.app-shell');
    expect(shell).toHaveAttribute('data-theme', 'dark');
    fireEvent.click(screen.getByTestId('theme-toggle'));
    expect(shell).toHaveAttribute('data-theme', 'light');
    expect(screen.getByTestId('theme-toggle')).toHaveTextContent('Dark mode');
  });

  it('shows and hides deployment history on demand', async () => {
    mockFetch();
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('deployment-info')).toHaveTextContent('nginx:alpine'));
    expect(screen.queryByTestId('history-item')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('toggle-history'));
    expect(screen.getAllByTestId('history-item')).toHaveLength(2);

    fireEvent.click(screen.getByTestId('toggle-history'));
    expect(screen.queryByTestId('history-item')).not.toBeInTheDocument();
  });

  it('re-checks health when Check again is pressed', async () => {
    const fetchMock = mockFetch();
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('health-status')).toHaveTextContent('Healthy'));

    const countHealthCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('/health')).length;
    const before = countHealthCalls();
    fireEvent.click(screen.getByTestId('refresh-health'));

    await waitFor(() => expect(countHealthCalls()).toBeGreaterThan(before));
  });

  it('shows an endpoint error and recovers after Retry', async () => {
    let attempts = 0;
    mockFetch({
      deployment: () => {
        attempts += 1;
        return attempts === 1 ? response({}, { ok: false, status: 503 }) : response(defaultDeployment);
      },
    });
    render(<App />);

    await waitFor(() => expect(screen.getByTestId('data-error')).toBeInTheDocument());
    fireEvent.click(within(screen.getByTestId('data-error')).getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(screen.queryByTestId('data-error')).not.toBeInTheDocument());
  });

  it('refreshes health and endpoint data from the top bar', async () => {
    const fetchMock = mockFetch();
    render(<App />);
    await waitFor(() => expect(screen.getAllByTestId('pipeline-step')).toHaveLength(3));
    await waitFor(() => expect(screen.getByTestId('health-status')).toHaveTextContent('Healthy'));

    const before = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByTestId('refresh-all'));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  });
});
