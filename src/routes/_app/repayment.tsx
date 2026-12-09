import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Wallet, CalendarDays, AlertCircle, CheckCircle2, RefreshCw, Printer, ChevronDown, ChevronRight } from 'lucide-react';
import { PageHeader, EmptyState, StatCard } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { ZhkBlockFilter, useZhkBlockFilter } from '@/components/zhk-block-filter';
import { useWorkProjects, useRepaymentRows } from '@/lib/construction-repayment-data';
import { repaymentTotals } from '@/lib/construction-repayment';
import { useAuth } from '@/hooks/use-auth';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/preferences';
import { formatDate } from '@/lib/constants';
import { useCompanyHeader, openPrintWindow, esc } from '@/lib/print';
import { toast } from 'sonner';

export const Route = createFileRoute('/_app/repayment')({
  head: () => ({ meta: [{ title: 'Пардохти қарз — Binosoz.tj' }, { name: 'description', content: 'Ҷадвали пардохти муштариён, бақия ва муҳлатҳои гузашта.' }, { property: 'og:title', content: 'Пардохти қарз — Binosoz.tj' }, { property: 'og:description', content: 'Ҷадвали пардохти муштариён, бақия ва муҳлатҳои гузашта.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: RepaymentPage,
});
function RepaymentPage() {
  const { companyId } = useAuth(); const { tr } = useT(); const { formatMoney } = usePrefs(); const company = useCompanyHeader();
  const projectsQuery = useWorkProjects(companyId); const projects = projectsQuery.data ?? [];
  const query = useRepaymentRows(companyId); const data = query.data;
  const [filter, setFilter] = useState({ zhkId: '', blockId: '' }); const allowed = useZhkBlockFilter(projects, filter);
  const [month, setMonth] = useState('all'); const [status, setStatus] = useState('all'); const [search, setSearch] = useState(''); const [expanded, setExpanded] = useState<string | null>(null);
  const now = new Date(); const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const schedules = data?.schedules ?? []; const months = [...new Set(schedules.map(s => s.due_date.slice(0, 7)))].sort();
  const list = (data?.sales ?? []).filter(s => !allowed || allowed.has(s.project_id)).map(sale => {
    const customer = data?.customers.find(c => c.id === sale.customer_id); const apartment = data?.apartments.find(a => a.id === sale.apartment_id); const project = projects.find(p => p.id === sale.project_id);
    const rows = schedules.filter(s => s.sale_id === sale.id && (month === 'all' || s.due_date.startsWith(month))).sort((a,b) => a.due_date.localeCompare(b.due_date));
    return { sale, customer, apartment, project, rows, totals: repaymentTotals(rows, today) };
  }).filter(r => r.rows.length && [r.customer?.fullname, r.customer?.phone, r.sale.sale_number, r.apartment?.apartment_number].join(' ').toLowerCase().includes(search.toLowerCase())).filter(r => status === 'all' || (status === 'overdue' ? r.totals.overdue > 0 : status === 'paid' ? r.totals.remaining === 0 : r.totals.remaining > 0));
  const totals = repaymentTotals(list.flatMap(r => r.rows), today);
  const print = () => {
    const contentHtml = `<h1>${esc(tr('Погашение'))}</h1><p>${esc(month === 'all' ? tr('Все месяцы') : month)}</p><table><thead><tr>${['Клиент', 'Блок', 'Договор', 'План платежей', 'Оплачено', 'Остаток', 'Просрочено'].map(label => `<th>${esc(tr(label))}</th>`).join('')}</tr></thead><tbody>${list.map(r => `<tr><td>${esc(r.customer?.fullname ?? '—')}</td><td>${esc(r.project?.name ?? '—')}</td><td>${esc(String(r.sale.sale_number ?? '—'))}</td>${[r.totals.planned,r.totals.paid,r.totals.remaining,r.totals.overdue].map(n => `<td>${esc(formatMoney(n))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    if (!openPrintWindow({ title: tr('Погашение'), company, contentHtml })) toast.error(tr('Разрешите всплывающие окна'));
  };
  return <div className="min-w-0 space-y-6">
    <PageHeader title={tr('Погашение')} actions={<><Button size="sm" variant="outline" onClick={() => { void query.refetch(); void projectsQuery.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />{tr('Обновить')}</Button><Button size="sm" variant="outline" onClick={print} disabled={!list.length}><Printer className="mr-2 h-4 w-4" />{tr('Печать')}</Button><Button size="sm" asChild><Link to="/payments"><Wallet className="mr-2 h-4 w-4" />{tr('Платежи')}</Link></Button></>} />
    <div className="flex flex-wrap items-end gap-3"><ZhkBlockFilter projects={projects} value={filter} onChange={setFilter} />
      <Select value={month} onValueChange={setMonth}><SelectTrigger className="w-full sm:w-44" aria-label={tr('Месяц')}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">{tr('Все месяцы')}</SelectItem>{months.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select>
      <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-full sm:w-48" aria-label={tr('Статус')}><SelectValue /></SelectTrigger><SelectContent>{[['all','Все статусы'],['unpaid','Не оплачено'],['overdue','Просрочено'],['paid','Оплачено']].map(([value,label]) => value && label ? <SelectItem key={value} value={value}>{tr(label)}</SelectItem> : null)}</SelectContent></Select>
      <Input className="w-full sm:max-w-xs" aria-label={tr('Поиск клиента или договора')} placeholder={tr('Поиск клиента или договора')} value={search} onChange={e => setSearch(e.target.value)} />
    </div>
    {query.isError || projectsQuery.isError ? <p role="alert" className="text-destructive">{tr('Хатогӣ ҳангоми боркунӣ')}</p> : query.isLoading || projectsQuery.isLoading ? <p role="status">{tr('Загрузка…')}</p> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><StatCard label={tr('План платежей')} value={formatMoney(totals.planned)} icon={CalendarDays} /><StatCard label={tr('Оплачено по графику')} value={formatMoney(totals.paid)} icon={CheckCircle2} accent="success" /><StatCard label={tr('Остаток по графику')} value={formatMoney(totals.remaining)} icon={Wallet} accent="warning" /><StatCard label={tr('Просрочено')} value={formatMoney(totals.overdue)} icon={AlertCircle} accent="destructive" /></div>
      {!list.length ? <EmptyState icon={Wallet} title={tr('Нет платежей за этот период')} /> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="border-b border-border bg-muted/40"><tr>{['Клиент','Блок','Договор','План платежей','Оплачено','Остаток','Просрочено',''].map((h,i) => <th key={i} className="px-3 py-3 text-left font-medium whitespace-nowrap">{tr(h)}</th>)}</tr></thead><tbody>{list.map(r => <RepaymentRow key={r.sale.id} row={r} today={today} expanded={expanded === r.sale.id} onToggle={() => setExpanded(expanded === r.sale.id ? null : r.sale.id)} />)}</tbody><tfoot className="border-t border-border font-semibold"><tr><td className="px-3 py-4" colSpan={3}>{tr('Итого')}</td>{[totals.planned, totals.paid, totals.remaining, totals.overdue].map((n,i) => <td key={i} className="px-3 py-4 whitespace-nowrap">{formatMoney(n)}</td>)}<td /></tr></tfoot></table></div>}
    </>}
  </div>;
}
function RepaymentRow({ row: r, today, expanded, onToggle }: { row: { sale: { id: string; project_id: string; sale_number: number | null }; customer: { fullname: string; phone: string | null } | undefined; apartment: { apartment_number: string } | undefined; project: { name: string } | undefined; rows: import('@/lib/construction-repayment').ScheduleRow[]; totals: ReturnType<typeof repaymentTotals> }; today: string; expanded: boolean; onToggle: () => void }) {
  const { tr } = useT(); const { formatMoney } = usePrefs();
  return <><tr className="border-b border-border hover:bg-muted/30"><td className="px-3 py-4"><Button variant="ghost" size="sm" className="h-auto max-w-72 justify-start whitespace-normal text-left" onClick={onToggle} aria-expanded={expanded}>{expanded ? <ChevronDown className="mr-2 h-4 w-4 shrink-0" /> : <ChevronRight className="mr-2 h-4 w-4 shrink-0" />}<span>{r.customer?.fullname ?? '—'}<span className="block text-xs text-muted-foreground">{r.customer?.phone}</span></span></Button></td><td className="px-3 py-4">{r.project?.name}<span className="block text-xs text-muted-foreground">{tr('кв.')} {r.apartment?.apartment_number ?? '—'}</span></td><td className="px-3 py-4">№{r.sale.sale_number ?? '—'}</td>{[r.totals.planned,r.totals.paid,r.totals.remaining,r.totals.overdue].map((n,i) => <td key={i} className={`px-3 py-4 whitespace-nowrap ${i === 3 && n > 0 ? 'text-destructive font-medium' : ''}`}>{formatMoney(n)}</td>)}<td className="px-3 py-4"><Button size="sm" variant="outline" asChild><Link to="/projects/$id" params={{ id: r.sale.project_id }} search={{ tab: 'payments' }}>{tr('Платежи')}</Link></Button></td></tr>
  {expanded && <tr className="bg-muted/20"><td colSpan={8} className="px-6 py-4"><h3 className="mb-3 font-medium">{tr('График платежей')}</h3><div className="divide-y divide-border">{r.rows.map(s => { const remaining = Math.max(Number(s.amount) - Number(s.paid_amount), 0); return <div key={s.id} className="flex flex-wrap items-center gap-4 py-2"><span>{formatDate(s.due_date)}</span><span>{formatMoney(Number(s.amount))}</span><span className="text-success">{tr('Оплачено')}: {formatMoney(Number(s.paid_amount))}</span><span>{tr('Остаток')}: {formatMoney(remaining)}</span><Badge variant={remaining > 0 && s.due_date < today ? 'destructive' : 'secondary'}>{tr(remaining === 0 ? 'Оплачено' : s.due_date < today ? 'Просрочено' : s.paid_amount > 0 ? 'Частично оплачено' : 'Не оплачено')}</Badge></div>; })}</div></td></tr>}
  </>;
}
