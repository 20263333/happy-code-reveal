/** One list of company Word templates, shared by the upload cards and the in-app editor. */
export const TEMPLATE_KINDS = [
  "full",
  "installment",
  "shop_full",
  "shop_installment",
  "schedule",
  "receipt",
  "expense_receipt",
] as const;

export type TemplateSlotKind = (typeof TEMPLATE_KINDS)[number];

export type TemplateColumn =
  | "docx_full_path"
  | "docx_installment_path"
  | "docx_shop_full_path"
  | "docx_shop_installment_path"
  | "docx_schedule_path"
  | "docx_receipt_path"
  | "docx_expense_receipt_path";

export type TemplateTagSet = "contract" | "receipt" | "expense";

/** `sample` is the built-in Word file used while the company has not saved its own. */
export const TEMPLATE_SLOTS: Record<TemplateSlotKind, { column: TemplateColumn; title: string; sample: string; tags: TemplateTagSet }> = {
  full: { column: "docx_full_path", title: "Шартномаи 100% (пардохти пурра)", sample: "/contract-templates/yusuf-100-clean.docx", tags: "contract" },
  installment: { column: "docx_installment_path", title: "Шартномаи рассрочка", sample: "/contract-templates/installment.docx", tags: "contract" },
  schedule: { column: "docx_schedule_path", title: "Шаблони график (ҷадвали пардохтҳо)", sample: "/contract-templates/payment-schedule.docx", tags: "contract" },
  receipt: { column: "docx_receipt_path", title: "Шаблони чек (квитансияи пардохт)", sample: "/contract-templates/receipt.docx", tags: "receipt" },
  expense_receipt: { column: "docx_expense_receipt_path", title: "Шаблони чеки расход", sample: "/contract-templates/receipt.docx", tags: "expense" },
  shop_full: { column: "docx_shop_full_path", title: "Мағоза — шартномаи 100%", sample: "/contract-templates/full-payment.docx", tags: "contract" },
  shop_installment: { column: "docx_shop_installment_path", title: "Мағоза — шартномаи рассрочка", sample: "/contract-templates/full-payment.docx", tags: "contract" },
};

export function isTemplateKind(value: string): value is TemplateSlotKind {
  return (TEMPLATE_KINDS as readonly string[]).includes(value);
}
