import { useCallback, useEffect, useState } from 'react';
import { appConfig } from '../config.js';
import { checkHealth } from '../health.js';

export const HEALTH_REFRESH_MS = 30000;

const HISTORY_LIMIT = 12;

const initialState = { phase: 'checking', history: [] };

export function useHealth() {
  const [health, setHealth] = useState(initialState);

  const run = useCallback(async (signal) => {
    setHealth((current) => ({ ...current, phase: 'checking' }));
    try {
      const result = await checkHealth(appConfig.healthUrl, signal);
      if (signal?.aborted) return;
      setHealth((current) => ({
        ...result,
        phase: 'healthy',
        history: [...(current.history || []), { ok: true, latencyMs: result.latencyMs }].slice(-HISTORY_LIMIT),
      }));
    } catch (error) {
      if (error.name === 'AbortError' || signal?.aborted) return;
      setHealth((current) => ({
        phase: 'unhealthy',
        message: error.message,
        checkedAt: new Date(),
        history: [...(current.history || []), { ok: false, latencyMs: null }].slice(-HISTORY_LIMIT),
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    run(controller.signal);
    const timer = setInterval(() => run(controller.signal), HEALTH_REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [run]);

  const refresh = useCallback(() => run(), [run]);

  return { health, refresh };
}
