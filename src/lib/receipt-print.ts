import { esc } from "./print";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";

export type ReceiptTemplate = {
  bg?: string | null;
  stamp?: string | null;
  inn?: string | null;
  address?: string | null;
  signer?: string | null;
  companyName?: string | null;
  companyPhone?: string | null;
};

export type ReceiptData = {
  receiptNo: string | number;
  date: string; // pre-formatted
  customerName: string;
  customerPhone?: string | null;
  projectName?: string | null;
  apartmentNumber?: string | number | null;
  amountText: string; // formatted with currency
  amountWords?: string | null; // amount spelled out in words
  method?: string | null;
  note?: string | null;
  fullPriceText?: string | null;
  paidTotalText?: string | null;
  remainingText?: string | null;
};

function qrUrl(text: string) {
  const svg = renderToStaticMarkup(createElement(QRCodeSVG, {
    value: text, size: 256, level: "M", marginSize: 4, xmlns: "http://www.w3.org/2000/svg",
  }));
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Opens print window with a filled receipt (uses company template background if set). */
export function openReceiptPrint(opts: {
  template: ReceiptTemplate;
  data: ReceiptData;
  qrPayload?: string;
  labels: {
    title: string; // "Квитанция"
    no: string;
    date: string;
    client: string;
    phone: string;
    project: string;
    apt: string;
    method: string;
    amount: string;
    fullPrice: string;
    paidTotal: string;
    remaining: string;
    signer: string;
    signature: string;
    inn: string;
    address: string;
    note: string;
    verify: string;
    copyClient?: string;
    copyOffice?: string;
    cutHere?: string;
  };
}) {
  const { template, data, qrPayload, labels } = opts;
  const background = template.bg;

  const rowsHtml = `
    <div class="row"><span>${esc(labels.no)}:</span><b>№ ${esc(String(data.receiptNo))}</b></div>
    <div class="row"><span>${esc(labels.date)}:</span><b>${esc(data.date)}</b></div>
    <div class="row"><span>${esc(labels.client)}:</span><b>${esc(data.customerName)}</b></div>
    ${data.customerPhone ? `<div class="row"><span>${esc(labels.phone)}:</span><b>${esc(data.customerPhone)}</b></div>` : ""}
    ${data.projectName ? `<div class="row"><span>${esc(labels.project)}:</span><b>${esc(data.projectName)}${data.apartmentNumber ? ` · ${esc(labels.apt)} ${esc(String(data.apartmentNumber))}` : ""}</b></div>` : ""}
    ${data.method ? `<div class="row"><span>${esc(labels.method)}:</span><b>${esc(data.method)}</b></div>` : ""}
    ${data.note ? `<div class="row"><span>${esc(labels.note)}:</span><b>${esc(data.note)}</b></div>` : ""}
  `;

  const totalsHtml = `
    <div class="amount-box">
      <div class="amount-label">${esc(labels.amount)}</div>
      <div class="amount-value">${esc(data.amountText)}</div>
      ${data.amountWords ? `<div class="amount-words">${esc(data.amountWords)}</div>` : ""}
    </div>
    ${(data.fullPriceText || data.paidTotalText || data.remainingText) ? `
    <table class="totals">
      ${data.fullPriceText ? `<tr><td>${esc(labels.fullPrice)}</td><td class="num">${esc(data.fullPriceText)}</td></tr>` : ""}
      ${data.paidTotalText ? `<tr><td>${esc(labels.paidTotal)}</td><td class="num">${esc(data.paidTotalText)}</td></tr>` : ""}
      ${data.remainingText ? `<tr class="remain"><td>${esc(labels.remaining)}</td><td class="num">${esc(data.remainingText)}</td></tr>` : ""}
    </table>` : ""}
  `;

  const stampHtml = template.stamp
    ? `<img class="stamp" src="${esc(template.stamp)}" alt="stamp" />`
    : "";

  const qrText = qrPayload?.trim() || [
    `${labels.title} № ${data.receiptNo}`,
    `${labels.date}: ${data.date}`,
    `${labels.client}: ${data.customerName}`,
    `${labels.amount}: ${data.amountText}`,
    template.companyName,
  ].filter(Boolean).join("\n");
  const qrHtml = `<div class="qr"><img src="${esc(qrUrl(qrText))}" alt="QR"/><div class="qr-txt">${esc(labels.verify)}</div></div>`;

  const bodyContent = background
    ? `
    <div class="overlay-wrap">
      <img class="bg" src="${esc(background)}" alt="bg" />
      <div class="overlay">
        <div class="content">
          <h1>${esc(labels.title)}</h1>
          ${rowsHtml}
          ${totalsHtml}
          <div class="foot">
            <div class="signer">
              ${template.signer ? `<div class="signer-name">${esc(template.signer)}</div>` : ""}
              <div class="signer-line">${esc(labels.signature)}: __________________</div>
            </div>
            ${stampHtml}
            ${qrHtml}
          </div>
        </div>
      </div>
    </div>`
    : `
    <div class="card">
      <div class="head">
        <div class="brand">${esc(template.companyName || "")}</div>
        <div class="meta">
          ${template.companyPhone ? `<div>☎ ${esc(template.companyPhone)}</div>` : ""}
          ${template.inn ? `<div>${esc(labels.inn)}: ${esc(template.inn)}</div>` : ""}
          ${template.address ? `<div>${esc(labels.address)}: ${esc(template.address)}</div>` : ""}
        </div>
      </div>
      <h1>${esc(labels.title)}</h1>
      ${rowsHtml}
      ${totalsHtml}
      <div class="foot">
        <div class="signer">
          ${template.signer ? `<div class="signer-name">${esc(template.signer)}</div>` : ""}
          <div class="signer-line">${esc(labels.signature)}: __________________</div>
        </div>
        ${stampHtml}
        ${qrHtml}
      </div>
    </div>`;

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(labels.title)} № ${esc(String(data.receiptNo))}</title>
    <style>
      * { font-family: Arial, sans-serif; box-sizing: border-box; }
      body { margin: 0; padding: 20px; background: #f4f4f4; color: #111; }
      h1 { font-size: 16px; margin: 6px 0 8px; text-align: center; letter-spacing: 0; }
      .card { width: 100%; max-width: 160mm; margin: 0 auto; background: #fff; padding: 4mm; border: 1px solid #ddd; border-radius: 4px; }
      .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding-bottom: 6px; border-bottom: 1px solid #333; margin-bottom: 6px; }
      .brand { font-size: 16px; font-weight: bold; overflow-wrap: anywhere; }
      .meta { max-width: 45%; font-size: 9px; color: #555; text-align: right; line-height: 1.3; overflow-wrap: anywhere; }
      .row { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; border-bottom: 1px dashed #ddd; font-size: 11px; line-height: 1.3; }
      .row span { color: #666; }
      .row b { max-width: 75%; color: #111; text-align: right; overflow-wrap: anywhere; }
      .amount-box { margin: 8px 0; padding: 6px; border: 1px solid #111; text-align: center; border-radius: 4px; }
      .amount-label { font-size: 9px; text-transform: uppercase; letter-spacing: 0; color: #666; }
      .amount-value { font-size: 20px; font-weight: bold; margin-top: 2px; }
      table.totals { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10px; }
      table.totals td { padding: 3px 6px; border: 1px solid #ccc; }
      table.totals td.num { text-align: right; font-weight: 600; }
      table.totals tr.remain td { background: #fff5f5; color: #b00; font-weight: bold; }
      .foot { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 8px; gap: 12px; }
      .signer { flex: 1; min-width: 0; font-size: 10px; overflow-wrap: anywhere; }
      .signer-name { font-weight: bold; margin-bottom: 4px; }
      .stamp { max-width: 60px; max-height: 60px; opacity: 0.85; }
      .qr { text-align: center; }
      .qr img { display: block; width: 22mm; height: 22mm; }
      .qr-txt { font-size: 8px; color: #888; margin-top: 2px; }
      .amount-words { margin-top: 3px; font-size: 10px; font-style: italic; color: #333; }

      /* Duplicate copies with a cut line between */
      .receipt-sheet { display: grid; grid-template-columns: minmax(0, 1fr) 10mm minmax(0, 1fr); width: 277mm; max-width: 100%; margin: 0 auto; align-items: stretch; }
      .receipt-copy { min-width: 0; break-inside: avoid; page-break-inside: avoid; }
      .cut { position: relative; align-self: stretch; margin: 0 auto; border-left: 1px dashed #999; width: 0; }
      .cut span { position: absolute; top: 50%; left: 0; transform: translate(-50%, -50%); writing-mode: vertical-rl; white-space: nowrap; background: #f4f4f4; padding: 8px 0; font-size: 8px; color: #888; letter-spacing: 0; }
      .cut-bottom { position: relative; grid-column: 1 / -1; border-top: 1px dashed #999; margin-top: 4mm; height: 3mm; }
      .cut-bottom span { position: absolute; top: 0; left: 50%; transform: translate(-50%, -50%); white-space: nowrap; background: #f4f4f4; padding: 0 8px; font-size: 8px; color: #888; letter-spacing: 0; }

      /* Overlay mode (custom background) */
      .overlay-wrap { position: relative; width: 100%; max-width: 160mm; margin: 0 auto; }
      .overlay-wrap .bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
      .overlay { position: relative; padding: 4mm; }
      .overlay .content { background: rgba(255,255,255,0.85); padding: 6px; border-radius: 4px; }

      /* Let the print dialog choose paper size and orientation. */
      @page { size: auto; margin: 10mm; }
      @media print {
        body { background: #fff; padding: 0; margin: 0; }
        .receipt-sheet { width: 100%; }
        .card { border: none; box-shadow: none; }
        .cut span, .cut-bottom span { background: #fff; }
      }
    </style></head><body>
    <main class="receipt-sheet">
    <section class="receipt-copy">
    ${bodyContent}
    </section>
    <div class="cut"><span>${esc(labels.cutHere || "✂ буред")}</span></div>
    <section class="receipt-copy">
    ${bodyContent}
    </section>
    <div class="cut-bottom"><span>${esc(labels.cutHere || "✂ буред")}</span></div>
    </main>
    <script>window.onload = async function(){ await Promise.all(Array.from(document.images, function(img){ return img.decode().catch(function(){}); })); window.print(); }</script>
    </body></html>`;

  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  return true;
}
