import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import pkg from "file-saver";
const { saveAs } = pkg;
import { supabase } from "@/integrations/supabase/client";
import { buildExpenseReceiptTags } from "./template-tags";

export type ExpenseReceiptDocxData = {
  expense_number?: string;
  expense_date?: string;
  project_name?: string;
  category?: string;
  description?: string;
  amount: number;
  recipient?: string;
  payment_method?: string;
  bank_name?: string;
  company_id?: string;
};

export async function downloadExpenseReceiptDocx(data: ExpenseReceiptDocxData) {
  let buf: ArrayBuffer | null = null;
  let companyData: any = null;

  if (data.company_id) {
    const [compRes, tplRes] = await Promise.all([
      (supabase as any).from("companies").select("name, receipt_signer, receipt_inn, phone").eq("id", data.company_id).maybeSingle(),
      (supabase as any).from("contract_templates").select("docx_expense_receipt_path, director_name, inn").eq("company_id", data.company_id).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    companyData = compRes.data;
    const tpl = tplRes.data;

    if (tpl?.docx_expense_receipt_path) {
      const { data: file, error } = await supabase.storage.from("contract-templates").download(tpl.docx_expense_receipt_path);
      if (!error && file) {
        buf = await file.arrayBuffer();
      }
    }
  }

  if (!buf) {
    const res = await fetch("/contract-templates/expense-receipt.docx").catch(() => null);
    if (res && res.ok) {
      buf = await res.arrayBuffer();
    } else {
      const r2 = await fetch("/contract-templates/receipt.docx");
      if (!r2.ok) throw new Error("Шаблони чеки хароҷот (DOCX) ёфт нашуд. Лутфан дар бахши Шаблонҳо онро бор кунед.");
      buf = await r2.arrayBuffer();
    }
  }

  const zip = new PizZip(buf);
  const doc = new Docxtemplater(zip, {
    delimiters: { start: "{{", end: "}}" },
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });

  const tags = buildExpenseReceiptTags({
    expense_number: data.expense_number || "",
    expense_date: data.expense_date || "",
    project_name: data.project_name || "",
    category: data.category || "",
    description: data.description || "",
    amount: data.amount,
    recipient: data.recipient || "",
    payment_method: data.payment_method || "",
    bank_name: data.bank_name || "",
    company_name: companyData?.name || "",
    company_director: companyData?.receipt_signer || "",
    company_tin: companyData?.receipt_inn || "",
  });

  doc.render({
    ...tags,
    receipt_number: tags.expense_number,
    receipt_date: tags.expense_date,
    date: tags.expense_date,
    total_price: tags.amount,
    total_price_words: tags.amount_words,
  });

  const out = doc.getZip().generate({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  saveAs(out, `Cheki-rashod-${(data.expense_number || "nav").replace(/[^\w-]+/g, "_")}.docx`);
}
