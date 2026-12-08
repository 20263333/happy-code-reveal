import { createFileRoute } from '@tanstack/react-router';
import { createHmac, timingSafeEqual } from 'crypto';
import { z } from 'zod';

// Relay to Google Sheets for the self-hosted server, which has no connector keys of its own.
// Access only with AI_PROXY_SECRET (the same shared secret as the AI relay), and only for the
// few spreadsheet calls the company copy needs; the response carries Google's answer, never ERP data.

const MAX_BODY_BYTES = 20 * 1024 * 1024;

function safeEqual(a: string, b: string): boolean {
  const ha = createHmac('sha256', 'sheets-proxy').update(a).digest();
  const hb = createHmac('sha256', 'sheets-proxy').update(b).digest();
  return timingSafeEqual(ha, hb);
}

const payload = z.object({ method: z.enum(['GET', 'POST']), path: z.string().min(1).max(400), body: z.unknown().optional() });

export const Route = createFileRoute('/api/public/sheets-proxy')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env['AI_PROXY_SECRET']?.trim();
        const provided = request.headers.get('x-ai-proxy-secret')?.trim() ?? '';
        if (!expected) return Response.json({ error: { message: 'Relay is not configured' } }, { status: 503 });
        if (!provided || !safeEqual(provided, expected)) return Response.json({ error: { message: 'Invalid proxy secret' } }, { status: 401 });

        const raw = await request.text();
        if (raw.length > MAX_BODY_BYTES) return Response.json({ error: { message: 'Payload too large' } }, { status: 413 });
        let parsed: z.infer<typeof payload>;
        try { parsed = payload.parse(JSON.parse(raw)); } catch { return Response.json({ error: { message: 'Invalid request' } }, { status: 400 }); }

        const { allowedSheetsCall, callSheetsGateway } = await import('@/lib/sheets-client.server');
        if (!allowedSheetsCall(parsed.method, parsed.path)) return Response.json({ error: { message: 'Call not allowed' } }, { status: 400 });
        const result = await callSheetsGateway(parsed.method, parsed.path, parsed.body);
        return new Response(result.text, { status: result.status, headers: { 'Content-Type': 'application/json' } });
      },
    },
  },
});
