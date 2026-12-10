export const APP_CONFIG = {
  appName: 'UniMove AI',
  tagline: 'Your city. Your journey.',
  defaultCityCode: 'pune',
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api/v1',
} as const;
