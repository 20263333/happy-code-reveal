/** Turns a company's records into the tabs of its Google Sheets copy. Pure: no I/O, so the layout is testable.
 * The sheet is only a copy for viewing; nothing is ever read back from it. */

export type Cell = string | number;
export type SheetTab = { title: string; header: string[]; rows: Cell[][] };

type Row = Record<string, unknown>;

export type CompanyRecords = {
  customers: Row[];
  projects: Row[];
  apartments: Row[];
  sales: Row[];
  payments: Row[];
  expenses: Row[];
  items: Row[];
  receipts: Row[];
  issues: Row[];
};

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value).trim());
const num = (value: unknown): Cell => {
  if (value === null || value === undefined || value === '') return '';
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : '';
};
const date = (value: unknown): string => text(value).slice(0, 10);

/** Google Sheets rejects a cell above 50 000 characters; long notes are cut instead of failing the whole copy. */
const clip = (value: unknown): string => text(value).slice(0, 5000);

const SALE_STATUS: Record<string, string> = { active: 'Фаъол', completed: 'Пурра пардохт шуд', cancelled: 'Қатъ шуд' };
const PAYMENT_STATUS: Record<string, string> = { confirmed: 'Тасдиқ шуд', pending: 'Интизор', rejected: 'Рад шуд' };

function passport(customer: Row): string {
  const parts = [text(customer['passport_series']), text(customer['passport_number'])].filter(Boolean).join(' ');
  return parts || text(customer['passport']);
}

export function buildTabs(records: CompanyRecords): SheetTab[] {
  const projects = new Map(records.projects.map(project => [text(project['id']), project]));
  const blockName = (id: unknown): string => {
    const project = projects.get(text(id));
    if (!project) return '';
    const parent = projects.get(text(project['parent_id']));
    return parent ? `${text(parent['name'])} / ${text(project['name'])}` : text(project['name']);
  };
  const customers = new Map(records.customers.map(customer => [text(customer['id']), customer]));
  const apartments = new Map(records.apartments.map(apartment => [text(apartment['id']), apartment]));
  const sales = new Map(records.sales.map(sale => [text(sale['id']), sale]));
  const customerName = (id: unknown): string => text(customers.get(text(id))?.['fullname']);

  return [
    {
      title: 'Мизоҷон',
      header: ['Ному насаб', 'Телефон', 'Шиноснома', 'Санаи додан', 'Аз ҷониби кӣ дода шуд', 'ИНН', 'Суроға', 'Санаи таваллуд', 'Ҳолат', 'Эзоҳ', 'Сабт шуд'],
      rows: records.customers.map(customer => [
        text(customer['fullname']), text(customer['phone']), passport(customer), date(customer['passport_issued_date']),
        text(customer['passport_issued_by']) || text(customer['issuing_authority']), text(customer['inn']), clip(customer['address']),
        date(customer['birth_date']), text(customer['status']), clip(customer['notes']), date(customer['created_at']),
      ]),
    },
    {
      title: 'Шартномаҳо',
      header: ['№', 'Сана', 'Блок', 'Хона', 'Масоҳат (м²)', 'Мизоҷ', 'Телефон', 'Маблағи умумӣ', 'Пардохт шуд', 'Бақия', 'Асъор', 'Рассрочка (моҳ)', 'Ҳолат'],
      rows: records.sales.map(sale => {
        const apartment = apartments.get(text(sale['apartment_id']));
        const status = text(sale['status']);
        return [
          num(sale['sale_number']), date(sale['created_at']), blockName(sale['project_id']), text(apartment?.['apartment_number']),
          num(sale['area_snapshot'] ?? apartment?.['area']), customerName(sale['customer_id']), text(customers.get(text(sale['customer_id']))?.['phone']),
          num(sale['full_price']), num(sale['paid_amount']), num(sale['remaining_amount']), text(sale['currency']),
          num(sale['installment_months']), SALE_STATUS[status] ?? status,
        ];
      }),
    },
    {
      title: 'Пардохтҳо',
      header: ['Сана', '№ чек', '№ шартнома', 'Блок', 'Мизоҷ', 'Маблағ', 'Асъор', 'Тарзи пардохт', 'Ҳолат', 'Эзоҳ'],
      rows: records.payments.map(payment => {
        const sale = sales.get(text(payment['sale_id']));
        const status = text(payment['status']);
        return [
          date(payment['payment_date']), num(payment['check_number']), num(sale?.['sale_number']), blockName(sale?.['project_id']),
          customerName(sale?.['customer_id']), num(payment['amount']), text(payment['currency']), text(payment['payment_method']),
          PAYMENT_STATUS[status] ?? status, clip(payment['note']),
        ];
      }),
    },
    {
      title: 'Хароҷот',
      header: ['Сана', 'Блок', 'Категория', 'Тавсиф', 'Маблағ', 'Асъор', 'Корманд', 'Манбаи маблағ'],
      rows: records.expenses.map(expense => [
        date(expense['expense_date']), blockName(expense['project_id']), text(expense['category']), clip(expense['description']),
        num(expense['amount']), text(expense['currency']), text(expense['employee_name']), text(expense['funding_source']),
      ]),
    },
    {
      title: 'Анбор',
      header: ['Номи мол', 'Воҳид', 'Бақия', 'Нархи воҳид', 'Ҳадди ақал'],
      rows: records.items.map(item => [text(item['name']), text(item['unit']), num(item['quantity']), num(item['unit_price']), num(item['min_quantity'])]),
    },
    {
      title: 'Анбор — воридот',
      header: ['Сана', 'Номи мол', 'Воҳид', 'Миқдор', 'Нархи воҳид', 'Ҷамъ', 'Таъминкунанда', '№ чек', 'Ҳолати пардохт'],
      rows: records.receipts.map(receipt => [
        date(receipt['receipt_date']), text(receipt['name']), text(receipt['unit']), num(receipt['quantity']), num(receipt['unit_price']),
        num(receipt['total']), text(receipt['supplier_fio']), text(receipt['check_number']), text(receipt['payment_status']),
      ]),
    },
    {
      title: 'Анбор — содирот',
      header: ['Сана', 'Номи мол', 'Воҳид', 'Миқдор', 'Нархи воҳид', 'Ҷамъ', 'Блок'],
      rows: records.issues.map(issue => [
        date(issue['issue_date']), text(issue['name']), text(issue['unit']), num(issue['quantity']), num(issue['unit_price']),
        num(issue['total']), blockName(issue['project_id']),
      ]),
    },
  ];
}

/** Splits the tabs into write requests of at most `limit` rows, so a large company never exceeds one request's size. */
export function writeBatches(tabs: SheetTab[], limit = 5000): { range: string; values: Cell[][] }[][] {
  const batches: { range: string; values: Cell[][] }[][] = [];
  let current: { range: string; values: Cell[][] }[] = [];
  let used = 0;
  for (const tab of tabs) {
    const all = [tab.header, ...tab.rows];
    for (let start = 0; start < all.length;) {
      if (used >= limit) { batches.push(current); current = []; used = 0; }
      const take = all.slice(start, start + (limit - used));
      current.push({ range: `'${tab.title}'!A${start + 1}`, values: take });
      used += take.length;
      start += take.length;
    }
  }
  if (current.length) batches.push(current);
  return batches;
}
