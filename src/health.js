// Calls the /health endpoint (served by Nginx in production) and measures the response time.
export async function checkHealth(url, signal) {
  const started = performance.now();
  const response = await fetch(url, { cache: 'no-store', signal });
  if (!response.ok) {
    throw new Error(`Health endpoint answered HTTP ${response.status}`);
  }
  const body = await response.json();
  if (body.status !== 'ok') {
    throw new Error(`Health endpoint reported status "${body.status}"`);
  }
  return {
    service: body.service || 'unknown',
    latencyMs: Math.round(performance.now() - started),
    checkedAt: new Date(),
  };
}
