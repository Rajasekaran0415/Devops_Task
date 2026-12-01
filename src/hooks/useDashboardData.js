import { useCallback, useEffect, useState } from 'react';
import { fallbackDeployment, fallbackPipeline, getDeployment, getPipeline } from '../services/dashboard.js';

const initialData = { deployment: fallbackDeployment, pipeline: fallbackPipeline };

export function useDashboardData() {
  const [data, setData] = useState(initialData);
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');

  const load = useCallback(async (signal) => {
    setState('loading');
    setError('');
    try {
      const [deployment, pipeline] = await Promise.all([getDeployment(signal), getPipeline(signal)]);
      if (signal?.aborted) return;
      setData({ deployment, pipeline });
      setState('ready');
    } catch (requestError) {
      if (requestError.name === 'AbortError' || signal?.aborted) return;
      setError(requestError.message || 'Dashboard data could not be loaded');
      setState('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const refresh = useCallback(() => {
    const controller = new AbortController();
    return load(controller.signal);
  }, [load]);

  return { data, state, error, refresh };
}
