// API V2 deployed on Azure App Service. Override the environment variable for local development.
const AZURE_DEFAULT = 'http://localhost:5099';

function trimSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

export const env = {
  /** ASP.NET Core API V2. Mobile không gọi Laravel. */
  apiUrl: trimSlash(process.env.EXPO_PUBLIC_API_URL?.trim() || AZURE_DEFAULT),
  requestTimeoutMs: 45_000,
} as const;
