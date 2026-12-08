/** One way to reach Google Sheets for both deployments: the hosted app calls the connector gateway with its own keys;
 * a self-hosted server has no such keys and goes through the hosted app's secret-protected relay instead. */

const GATEWAY_URL = 'https://connector-gateway.lovable.dev/google_sheets';

export class SheetsError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type Transport = { kind: 'gateway'; lovableKey: string; connectionKey: string } | { kind: 'relay'; url: string; secret: string };

function resolveTransport(): Transport | null {
  const lovableKey = process.env['LOVABLE_API_KEY']?.trim();
  const connectionKey = process.env['GOOGLE_SHEETS_API_KEY']?.trim();
  if (lovableKey && connectionKey) return { kind: 'gateway', lovableKey, connectionKey };
  const secret = process.env['AI_PROXY_SECRET']?.trim();
  const url = process.env['SHEETS_PROXY_URL']?.trim() || process.env['AI_PROXY_URL']?.trim().replace(/\/ai-proxy\/?$/, '/sheets-proxy');
  if (secret && url && url.endsWith('/sheets-proxy')) return { kind: 'relay', url, secret };
  return null;
}

export function sheetsAvailable(): boolean { return resolveTransport() !== null; }

/** Only these Sheets calls are ever made; the relay enforces the same list so its secret cannot reach anything else. */
export function allowedSheetsCall(method: string, path: string): boolean {
  if (method === 'POST' && path === '/v4/spreadsheets') return true;
  if (method === 'GET') return /^\/v4\/spreadsheets\/[A-Za-z0-9_-]{10,120}\?fields=sheets\.properties$/.test(path);
  if (method === 'POST') return /^\/v4\/spreadsheets\/[A-Za-z0-9_-]{10,120}(:batchUpdate|\/values:batchClear|\/values:batchUpdate)$/.test(path);
  return false;
}

/** Calls the gateway directly; used by the hosted app and by the relay route. Returns the provider's status and body text. */
export async function callSheetsGateway(method: 'GET' | 'POST', path: string, body: unknown): Promise<{ status: number; text: string }> {
  const lovableKey = process.env['LOVABLE_API_KEY']?.trim();
  const connectionKey = process.env['GOOGLE_SHEETS_API_KEY']?.trim();
  if (!lovableKey || !connectionKey) return { status: 503, text: JSON.stringify({ error: { message: 'Google Sheets is not connected' } }) };
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${lovableKey}`, 'X-Connection-Api-Key': connectionKey, 'Content-Type': 'application/json' },
    ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
  });
  return { status: response.status, text: await response.text() };
}

function providerMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: unknown } | string; message?: unknown };
    const message = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message ?? parsed.message;
    if (typeof message === 'string') return message.slice(0, 300);
  } catch { /* not JSON */ }
  return raw.slice(0, 200);
}

export async function sheetsRequest<T = unknown>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const transport = resolveTransport();
  if (!transport) throw new SheetsError(503, 'Google Sheets пайваст нашудааст');
  if (!allowedSheetsCall(method, path)) throw new SheetsError(400, 'Дархости номаълум ба Google Sheets');
  let result: { status: number; text: string };
  if (transport.kind === 'gateway') result = await callSheetsGateway(method, path, body);
  else {
    const response = await fetch(transport.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-AI-Proxy-Secret': transport.secret },
      body: JSON.stringify({ method, path, body: body ?? null }),
    });
    result = { status: response.status, text: await response.text() };
  }
  if (result.status < 200 || result.status >= 300) {
    const message = providerMessage(result.text);
    console.error(`[sheets] ${method} ${path.replace(/spreadsheets\/[^/:?]+/, 'spreadsheets/…')} failed [${result.status}]: ${message}`);
    throw new SheetsError(result.status, message);
  }
  try { return JSON.parse(result.text) as T; } catch { return {} as T; }
}
