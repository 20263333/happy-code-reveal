import { buildTabs, writeBatches, type CompanyRecords, type SheetTab } from './sheets-export';
import { sheetsRequest, SheetsError } from './sheets-client.server';

type Row = Record<string, unknown>;
// The admin client is used loosely typed: the self-hosted schema may lack columns the hosted types require.
type Admin = { from: (table: string) => any };

async function admin(): Promise<Admin> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as Admin;
}

async function readAll(what: string, page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: { message?: string } | null }>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; from < 300_000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error || !data) throw new Error(`Хондани «${what}» нашуд: ${error?.message ?? 'номаълум'}`);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

async function readIn(db: Admin, table: string, column: string, ids: string[], order: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let start = 0; start < ids.length; start += 150) {
    const chunk = ids.slice(start, start + 150);
    rows.push(...await readAll(table, (from, to) => db.from(table).select('*').in(column, chunk).order(order).order('id').range(from, to)));
  }
  return rows;
}

/** Every read is scoped to the one company: by company_id, or through that company's own blocks and contracts. */
export async function loadCompanyRecords(db: Admin, companyId: string): Promise<CompanyRecords> {
  const own = (table: string, order: string) => readAll(table, (from, to) => db.from(table).select('*').eq('company_id', companyId).order(order).order('id').range(from, to));
  const [customers, projects, sales, items, receipts, issues] = await Promise.all([
    own('customers', 'created_at'), own('projects', 'created_at'), own('sales', 'created_at'),
    own('warehouse_items', 'name'), own('warehouse_receipts', 'receipt_date'), own('warehouse_issues', 'issue_date'),
  ]);
  const projectIds = projects.map(project => String(project['id']));
  const saleIds = sales.map(sale => String(sale['id']));
  const [apartments, expenses, payments] = await Promise.all([
    readIn(db, 'apartments', 'project_id', projectIds, 'apartment_number'),
    readIn(db, 'expenses', 'project_id', projectIds, 'expense_date'),
    readIn(db, 'payments', 'sale_id', saleIds, 'payment_date'),
  ]);
  const byDate = (key: string) => (a: Row, b: Row) => String(a[key] ?? '').localeCompare(String(b[key] ?? ''));
  return { customers, projects, apartments, sales, payments: payments.sort(byDate('payment_date')), expenses: expenses.sort(byDate('expense_date')), items, receipts, issues };
}

type SheetMeta = { properties?: { title?: string; sheetId?: number } };

async function createSpreadsheet(name: string, tabs: SheetTab[]): Promise<{ id: string; url: string; sheets: SheetMeta[] }> {
  const created = await sheetsRequest<{ spreadsheetId?: string; spreadsheetUrl?: string; sheets?: SheetMeta[] }>('POST', '/v4/spreadsheets', {
    properties: { title: `Binosoz — ${name}`.slice(0, 200) },
    sheets: tabs.map(tab => ({ properties: { title: tab.title } })),
  });
  if (!created.spreadsheetId) throw new SheetsError(502, 'Google ҷадвалро насохт');
  return { id: created.spreadsheetId, url: created.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`, sheets: created.sheets ?? [] };
}

/** Makes sure every tab exists and returns each tab's sheet id; null when the spreadsheet itself is gone. */
async function ensureTabs(id: string, tabs: SheetTab[]): Promise<SheetMeta[] | null> {
  let sheets: SheetMeta[];
  try {
    sheets = (await sheetsRequest<{ sheets?: SheetMeta[] }>('GET', `/v4/spreadsheets/${id}?fields=sheets.properties`)).sheets ?? [];
  } catch (error) {
    if (error instanceof SheetsError && error.status === 404) return null;
    throw error;
  }
  const have = new Set(sheets.map(sheet => sheet.properties?.title));
  const missing = tabs.filter(tab => !have.has(tab.title));
  if (!missing.length) return sheets;
  const added = await sheetsRequest<{ replies?: { addSheet?: SheetMeta }[] }>('POST', `/v4/spreadsheets/${id}:batchUpdate`, {
    requests: missing.map(tab => ({ addSheet: { properties: { title: tab.title } } })),
  });
  return [...sheets, ...(added.replies ?? []).map(reply => reply.addSheet ?? {})];
}

export type SheetSyncResult = { url: string; counts: Record<string, number>; syncedAt: string };

/** Rewrites one company's spreadsheet from the ERP; creates it on first use. One attempt, no automatic repeats. */
export async function syncCompanySheet(companyId: string): Promise<SheetSyncResult> {
  const db = await admin();
  const company = await db.from('companies').select('id,name').eq('id', companyId).maybeSingle();
  if (company.error || !company.data) throw new Error('Ширкат ёфт нашуд');
  const existing = await db.from('company_sheets').select('spreadsheet_id,spreadsheet_url').eq('company_id', companyId).maybeSingle();
  if (existing.error) throw new Error('Ҷадвали танзимот дар сервер нест; навсозии серверро иҷро кунед');
  let target: { id: string; url: string } | null = existing.data ? { id: existing.data.spreadsheet_id, url: existing.data.spreadsheet_url } : null;

  try {
    const tabs = buildTabs(await loadCompanyRecords(db, companyId));
    let sheets = target ? await ensureTabs(target.id, tabs) : null;
    if (!target || !sheets) {
      const created = await createSpreadsheet(String(company.data.name ?? ''), tabs);
      target = { id: created.id, url: created.url };
      sheets = created.sheets;
      // Saved at once, so a failure further down never leaves an orphan spreadsheet that the next run would duplicate.
      const saved = await db.from('company_sheets').upsert({ company_id: companyId, spreadsheet_id: target.id, spreadsheet_url: target.url, last_status: 'pending', updated_at: new Date().toISOString() });
      if (saved.error) throw new Error('Суроғаи ҷадвал сабт нашуд');
    }
    const sheetId = new Map(sheets.map(sheet => [sheet.properties?.title, sheet.properties?.sheetId]));
    await sheetsRequest('POST', `/v4/spreadsheets/${target.id}/values:batchClear`, { ranges: tabs.map(tab => `'${tab.title}'`) });
    await sheetsRequest('POST', `/v4/spreadsheets/${target.id}:batchUpdate`, {
      requests: tabs.filter(tab => typeof sheetId.get(tab.title) === 'number').map(tab => ({
        updateSheetProperties: {
          properties: { sheetId: sheetId.get(tab.title), gridProperties: { rowCount: tab.rows.length + 50, columnCount: tab.header.length + 2, frozenRowCount: 1 } },
          fields: 'gridProperties.rowCount,gridProperties.columnCount,gridProperties.frozenRowCount',
        },
      })),
    });
    // RAW: cell text is stored as written, so a name starting with "=" can never run as a formula.
    for (const data of writeBatches(tabs)) {
      await sheetsRequest('POST', `/v4/spreadsheets/${target.id}/values:batchUpdate`, { valueInputOption: 'RAW', data });
    }
    const counts = Object.fromEntries(tabs.map(tab => [tab.title, tab.rows.length]));
    const syncedAt = new Date().toISOString();
    await db.from('company_sheets').update({ last_synced_at: syncedAt, last_status: 'ok', last_error: null, row_counts: counts, updated_at: syncedAt }).eq('company_id', companyId);
    return { url: target.url, counts, syncedAt };
  } catch (error) {
    const message = error instanceof SheetsError
      ? (error.status === 429 ? 'Google маҳдудияти дақиқаро расонд; баъд аз як дақиқа такрор кунед' : `Google Sheets [${error.status}]: ${error.message}`)
      : error instanceof Error ? error.message : 'Хатои номаълум';
    if (target) await db.from('company_sheets').update({ last_status: 'error', last_error: message.slice(0, 500), updated_at: new Date().toISOString() }).eq('company_id', companyId);
    throw new Error(message);
  }
}

export type CompanySheetRow = { company_id: string; name: string; url: string | null; synced_at: string | null; status: string | null; error: string | null; rows: number };

export async function listCompanySheets(): Promise<CompanySheetRow[]> {
  const db = await admin();
  const companies = await db.from('companies').select('id,name,is_demo').order('name');
  if (companies.error) throw new Error(companies.error.message);
  const sheets = await db.from('company_sheets').select('company_id,spreadsheet_url,last_synced_at,last_status,last_error,row_counts');
  const byCompany = new Map<string, Row>(((sheets.data ?? []) as Row[]).map(sheet => [String(sheet['company_id']), sheet]));
  return ((companies.data ?? []) as Row[]).filter(company => company['is_demo'] !== true).map(company => {
    const sheet = byCompany.get(String(company['id']));
    const counts = (sheet?.['row_counts'] ?? {}) as Record<string, unknown>;
    return {
      company_id: String(company['id']), name: String(company['name'] ?? ''),
      url: sheet ? String(sheet['spreadsheet_url']) : null,
      synced_at: sheet?.['last_synced_at'] ? String(sheet['last_synced_at']) : null,
      status: sheet ? String(sheet['last_status']) : null,
      error: sheet?.['last_error'] ? String(sheet['last_error']) : null,
      rows: Object.values(counts).reduce<number>((sum, value) => sum + (Number(value) || 0), 0),
    };
  });
}

/** Nightly refresh of the companies that already have a spreadsheet; stops at the first Google limit so it never loops. */
export async function syncAllCompanySheets(): Promise<{ total: number; ok: number; failed: number }> {
  const db = await admin();
  const sheets = await db.from('company_sheets').select('company_id');
  const ids = ((sheets.data ?? []) as Row[]).map(sheet => String(sheet['company_id']));
  let ok = 0, failed = 0;
  for (const id of ids) {
    try { await syncCompanySheet(id); ok += 1; } catch (error) {
      failed += 1;
      if (error instanceof Error && error.message.includes('маҳдудияти')) break;
    }
  }
  return { total: ids.length, ok, failed };
}
