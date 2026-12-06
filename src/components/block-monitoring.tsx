import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { Building2, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { Line, LineChart, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/preferences';
import { getBlockMonitoring } from '@/lib/block-monitoring.functions';

export function BlockMonitoring({ companyId, projectIds }: { companyId: string | null; projectIds: Set<string> | null }) {
  const { tr, lang } = useT();
  const { formatMoney } = usePrefs();
  const [year, setYear] = useState(new Date().getFullYear());
  const load = useServerFn(getBlockMonitoring);
  const ids = projectIds ? Array.from(projectIds).sort() : null;
  const { data, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['block-monitoring', companyId, ids, year],
    enabled: !!companyId,
    queryFn: () => load({ data: { project_ids: ids, year } }),
    staleTime: 60_000,
  });
  const months = (data?.months ?? []).map(m => ({ ...m, label: new Date(year, m.month - 1, 1).toLocaleDateString(lang === 'tg' ? 'tg-TJ' : 'ru-RU', { month: 'short' }) }));
  return <section className="min-w-0 space-y-6 border-t border-border pt-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="flex items-center gap-2 text-lg font-semibold"><Building2 className="h-5 w-5 text-primary" />{tr('Мониторинг блоков')}</h2><p className="text-xs text-muted-foreground">{tr('За всё время')}</p></div>
      <Button size="icon" variant="outline" aria-label={tr('Навсозӣ')} title={tr('Навсозӣ')} disabled={isFetching} onClick={() => void refetch()}><RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /></Button>
    </div>
    {isPending ? <p role="status" className="text-sm text-muted-foreground">{tr('Загрузка данных…')}</p> : isError ? <p role="alert" className="text-sm text-destructive">{tr('Не удалось загрузить показатели')}</p> : !data?.blocks.length ? <p className="text-sm text-muted-foreground">{tr('Нет доступных блоков')}</p> : <>
      <div className="max-w-full overflow-x-auto">
        <table className="w-full min-w-[850px] text-sm">
          <thead className="border-b border-border text-xs text-muted-foreground"><tr>{['Блок', 'Продано квартир', 'Договоры, сом.', 'Получено, сом.', 'Осталось получить, сом.', 'Расходы, сом.', 'Ход строительства'].map(label => <th key={label} className="px-3 py-3 text-left font-medium">{tr(label)}</th>)}</tr></thead>
          <tbody>{data.blocks.map(block => <tr key={block.id} className="border-b border-border">
            <td className="px-3 py-4"><Button variant="link" asChild className="h-auto p-0"><Link to="/projects/$id" params={{ id: block.id }}>{block.name}</Link></Button></td>
            <td className="px-3 py-4 tabular-nums">{block.stats ? `${block.stats.sold} / ${block.stats.apartmentsTotal}` : '—'}</td>
            {[block.stats?.revenue, block.stats?.paymentsSum, block.stats?.totalDebt, block.stats?.expensesSum].map((value, i) => <td key={i} className={`whitespace-nowrap px-3 py-4 tabular-nums ${i === 2 ? 'text-destructive' : ''}`}>{value == null ? <span title={tr('Не удалось загрузить показатели')}>—</span> : formatMoney(value)}</td>)}
            <td className="min-w-36 px-3 py-4">{block.progress == null ? <span className="text-xs text-muted-foreground">{block.stages == null ? tr('Не удалось загрузить показатели') : tr('Нет этапов')}</span> : <div className="space-y-2"><span className="font-medium tabular-nums">{block.progress}%</span><Progress value={block.progress} className="h-1.5" /></div>}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{tr('Поступления и расходы по месяцам')}</h3><div className="flex items-center gap-2"><Button size="icon" variant="outline" disabled={year <= 2000} aria-label={tr('Предыдущий год')} onClick={() => setYear(y => y - 1)}><ChevronLeft className="h-4 w-4" /></Button><span className="w-12 text-center tabular-nums">{year}</span><Button size="icon" variant="outline" disabled={year >= 2100} aria-label={tr('Следующий год')} onClick={() => setYear(y => y + 1)}><ChevronRight className="h-4 w-4" /></Button></div></div>
        <div className="flex flex-wrap gap-4 text-xs"><span className="text-success">● {tr('Поступления')}</span><span className="text-warning">● {tr('Расходы')}</span><span className="text-primary">● {tr('Разница')}</span></div>
        {data.months == null ? <p role="alert" className="text-destructive">{tr('Не удалось загрузить показатели')}</p> : <div className="h-72 w-full min-w-0"><ResponsiveContainer width="100%" height="100%"><LineChart data={months} margin={{ left: 0, right: 16, top: 12, bottom: 8 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="label" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} /><YAxis width={64} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} tickFormatter={value => Number(value).toLocaleString('ru-RU', { notation: 'compact' })} /><Tooltip formatter={(value: number, name: string) => [formatMoney(value), tr(name)]} contentStyle={{ background: 'var(--card)', color: 'var(--foreground)', borderColor: 'var(--border)' }} /><Line name="Поступления" dataKey="received" stroke="var(--success)" strokeWidth={2} dot={false} isAnimationActive={false} /><Line name="Харочот" dataKey="expenses" stroke="var(--warning)" strokeWidth={2} dot={false} isAnimationActive={false} /><Line name="Разница" dataKey="difference" stroke="var(--primary)" strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div>}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.blocks.filter(block => block.stages?.length).map(block => <article key={block.id} className="rounded-lg border border-border bg-card p-4"><h3 className="mb-4 font-semibold">{block.name}</h3><div className="space-y-3">{block.stages?.map((stage, i) => <div key={i} className="space-y-1.5"><div className="flex justify-between gap-3 text-sm"><span className="min-w-0 break-words">{stage.name}</span><span className="shrink-0 tabular-nums">{stage.progress}%</span></div><Progress value={stage.progress} className="h-1.5" /></div>)}</div><Button asChild variant="link" className="mt-3 h-auto px-0"><Link to="/projects/$id" params={{ id: block.id }}>{tr('Открыть блок')}</Link></Button></article>)}</div>
    </>}
  </section>;
}
