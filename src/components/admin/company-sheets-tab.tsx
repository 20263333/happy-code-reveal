import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ExternalLink, RefreshCw, Sheet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { listCompanySheetsForAdmin, syncCompanySheetForAdmin } from '@/lib/sheets-export.functions';

/** Super Admin: нусхаи маълумоти ҳар ширкат дар Google Sheets. Ҷадвал танҳо нусха аст; тағйири он ба барнома барнамегардад. */
export function CompanySheetsTab() {
  const queryClient = useQueryClient();
  const list = useServerFn(listCompanySheetsForAdmin);
  const sync = useServerFn(syncCompanySheetForAdmin);
  const [busy, setBusy] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const query = useQuery({ queryKey: ['admin-company-sheets'], queryFn: () => list() });

  async function run(companyId: string, quiet = false): Promise<boolean> {
    setBusy(companyId);
    try {
      await sync({ data: { company_id: companyId } });
      if (!quiet) toast.success('Ҷадвал нав шуд');
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Ҷадвал нав нашуд');
      return false;
    } finally {
      setBusy(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-company-sheets'] });
    }
  }

  async function runAll() {
    setRunningAll(true);
    let done = 0;
    for (const company of query.data?.companies ?? []) {
      // Баъди хатои аввал қатъ мешавад, то маҳдудияти Google такрор нашавад.
      if (!(await run(company.company_id, true))) break;
      done += 1;
    }
    setRunningAll(false);
    toast.info(`Нав шуд: ${done} ширкат`);
  }

  const companies = query.data?.companies ?? [];
  const working = busy !== null || runningAll;

  return (
    <Card>
      <CardHeader className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2"><Sheet className="h-5 w-5 shrink-0" /> Google Sheets</CardTitle>
          <CardDescription>
            Барои ҳар ширкат як ҷадвали алоҳида дар Google-и шумо: мизоҷон, шартномаҳо, пардохтҳо, хароҷот ва анбор.
            Ҷадвал танҳо нусха аст — тағйироти дастӣ дар он ба барнома барнамегардад ва ҳангоми навсозӣ аз нав навишта мешавад.
          </CardDescription>
        </div>
        <Button onClick={runAll} disabled={working || !query.data?.available || companies.length === 0} className="shrink-0">
          <RefreshCw className={`mr-2 h-4 w-4 ${runningAll ? 'animate-spin' : ''}`} /> Ҳамаро нав кардан
        </Button>
      </CardHeader>
      <CardContent>
        {query.isLoading && <p className="text-sm text-muted-foreground">Бор шуда истодааст…</p>}
        {query.isError && <p className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : 'Рӯйхат бор нашуд'}</p>}
        {query.data && !query.data.available && (
          <p className="mb-3 text-sm text-destructive">Google Sheets дар ин сервер пайваст нашудааст.</p>
        )}
        <div className="divide-y">
          {companies.map(company => (
            <div key={company.company_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3" data-testid="company-sheet-row">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium">{company.name}</span>
                  {company.status === 'ok' && <Badge variant="secondary">{company.rows} сатр</Badge>}
                  {company.status === 'error' && <Badge variant="destructive">Хато</Badge>}
                  {!company.url && <Badge variant="outline">Ҷадвал нест</Badge>}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {company.synced_at ? `Охирин навсозӣ: ${new Date(company.synced_at).toLocaleString('ru-RU')}` : 'Ҳанӯз фиристода нашудааст'}
                </p>
                {company.status === 'error' && company.error && <p className="text-xs text-destructive">{company.error}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {company.url && (
                  <Button asChild variant="outline" size="sm">
                    <a href={company.url} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 h-4 w-4" /> Кушодан</a>
                  </Button>
                )}
                <Button size="sm" onClick={() => run(company.company_id)} disabled={working || !query.data?.available}>
                  <RefreshCw className={`mr-1 h-4 w-4 ${busy === company.company_id ? 'animate-spin' : ''}`} />
                  {company.url ? 'Нав кардан' : 'Сохтан'}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
