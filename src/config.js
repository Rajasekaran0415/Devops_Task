// All runtime settings come from Vite environment variables (.env.development / .env.production).
const env = import.meta.env;

export const appConfig = {
  name: env.VITE_APP_NAME || 'DevOps Deployment Dashboard',
  environment: env.VITE_APP_ENV || 'development',
  version: env.VITE_APP_VERSION || '0.0.0',
  buildNumber: env.VITE_BUILD_NUMBER || 'local',
  commit: env.VITE_GIT_COMMIT || 'unknown',
  builtAt: env.VITE_DEPLOYED_AT || 'unknown',
  healthUrl: env.VITE_HEALTH_URL || '/health',
};

export const isProduction = appConfig.environment.toLowerCase() === 'production';
