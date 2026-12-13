import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { drawingPdfText } from '@/lib/drawing-pdf';
import { drawingBars, type DrawingBar } from '@/lib/rebar-drawing';
import type { RebarLine } from '@/lib/construction-detail';
import { useT } from '@/lib/i18n';
/** Candidate rows never change the quantity until the owner reviews and confirms them. */
export function RebarDrawingImport({ onConfirm }: { onConfirm: (rows: RebarLine[]) => void }) {
  const { tr } = useT();
  const [rows, setRows] = useState<DrawingBar[]>([]), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const read = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setRows([]); setNote('');
    try {
      const { text, truncated } = await drawingPdfText(file);
      const found = drawingBars(text); setRows(found);
      setNote(tr(truncated ? 'Прочитана только часть PDF. Проверьте полноту списка.' : found.length ? 'Проверьте строки из PDF перед добавлением. Количество элемента ещё не изменено.' : 'Явные размеры арматуры не найдены. Скан или таблицу без единиц заполните вручную.'));
    } catch { setNote(tr('Не удалось прочитать PDF. Максимальный размер — 20 МБ.')); }
    finally { setBusy(false); }
  };
  const valid = rows.length > 0 && rows.every(row => Number.isFinite(row.diameter) && row.diameter >= 2 && row.diameter <= 80 && Number.isFinite(row.length) && row.length > 0 && row.length <= 100 && Number.isInteger(row.count) && row.count > 0 && row.count <= 1_000_000);
  return <div className="mt-3 space-y-2 rounded-md border border-border p-3">
    <label className="grid gap-2 text-sm font-medium">{tr('Арматура из PDF')}
      <Input aria-label={tr('Арматура из PDF')} type="file" accept="application/pdf" disabled={busy} onChange={event => { void read(event.target.files?.[0]); event.target.value = ''; }} />
    </label>
    <p className="text-xs text-muted-foreground">{tr('Поддерживаются строки с явными единицами: Ø12 × 6 м × 100 шт или Ø12 L=6000 мм n=100. Размеры с рисунка не угадываются.')}</p>
    {busy ? <p role="status">{tr('Загрузка…')}</p> : note ? <p role="status" className="text-xs text-muted-foreground">{note}</p> : null}
    {rows.length > 0 ? <div data-testid="rebar-pdf-review" className="max-h-64 space-y-2 overflow-y-auto">{rows.map((row, i) => <div key={i} className="rounded border border-border p-2">
      <p className="break-words text-xs text-muted-foreground">{row.source}</p>
      <div className="mt-1 grid grid-cols-3 gap-2">{(['diameter', 'length', 'count'] as const).map((key, index) => <label key={key} className="grid gap-1 text-xs">{tr(['Диаметр, мм', 'Длина, м', 'Штук'][index] ?? '')}
        <Input type="number" aria-label={`${tr(['Диаметр, мм', 'Длина, м', 'Штук'][index] ?? '')} ${i + 1}`} value={row[key]} onChange={event => setRows(old => old.map((item, at) => at === i ? { ...item, [key]: Number(event.target.value) } : item))} />
      </label>)}</div>
      <Button type="button" variant="ghost" size="sm" onClick={() => setRows(old => old.filter((_, at) => at !== i))}>{tr('Удалить')}</Button>
    </div>)}</div> : null}
    {rows.length > 0 ? <Button type="button" size="sm" disabled={!valid || busy} onClick={() => { onConfirm(rows.map(({ diameter, length, count }) => ({ diameter, length, count }))); setRows([]); setNote(tr('Строки добавлены в расчёт. Нажмите «Подставить», затем сохраните элемент.')); }}>{tr('Подтвердить строки из PDF')}</Button> : null}
  </div>;
}
