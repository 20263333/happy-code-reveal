import { createFileRoute } from '@tanstack/react-router';
import { createHmac, timingSafeEqual } from 'crypto';

// Nightly refresh of the companies' Google Sheets copies. Public path, so the caller must present the
// scheduler secret (SMS_CRON_SECRET); the answer carries only counts, never company data.

function safeEqual(a: string, b: string): boolean {
  const ha = createHmac('sha256', 'sheets-sync').update(a).digest();
  const hb = createHmac('sha256', 'sheets-sync').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export const Route = createFileRoute('/api/public/hooks/sheets-sync')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env['SMS_CRON_SECRET']?.trim();
        if (!expected) return Response.json({ ok: false, error: 'server not configured' }, { status: 503 });
        const provided = (request.headers.get('x-cron-secret') ?? (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')).trim();
        if (!provided || !safeEqual(provided, expected)) return Response.json({ ok: false, error: 'Forbidden' }, { status: 403 });
        try {
          const { syncAllCompanySheets } = await import('@/lib/sheets-export.server');
          const result = await syncAllCompanySheets();
          return Response.json({ ok: true, total: result.total, refreshed: result.ok, failed: result.failed });
        } catch {
          return Response.json({ ok: false, error: 'sync failed' }, { status: 500 });
        }
      },
    },
  },
});
