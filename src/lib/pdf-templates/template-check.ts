import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

/** Repairs common Word typos: a placeholder that lost its opening «{{» (e.g. «block_name}}»). */
export function repairTemplateZip(zip: PizZip) {
  for (const name of Object.keys(zip.files)) {
    if (!/^word\/(document|header\d*|footer\d*)\.xml$/.test(name)) continue;
    const file = zip.files[name];
    if (!file) continue;
    const xml = file.asText();
    const fixed = xml.replace(/>([^<>{}]*?)([A-Za-z_][A-Za-z0-9_]*)\}\}</g, (m, pre: string, tag: string) =>
      pre.includes("{{") || /\{\{\s*$/.test(pre) ? m : `>${pre}{{${tag}}}<`,
    );
    if (fixed !== xml) zip.file(name, fixed);
  }
}

export function describeDocxError(e: unknown): string {
  const err = e as any;
  const list: any[] = err?.properties?.errors ?? [];
  if (list.length) {
    const details = list
      .slice(0, 5)
      .map((x) => {
        const p = x?.properties ?? {};
        const tag = p.xtag || p.id || "";
        return `${p.explanation || x?.message || "хатоги"}${tag ? ` (${tag})` : ""}`;
      })
      .join("; ");
    return `Шаблони Word хато дорад: ${details}. Тегҳоро дар файли Word тафтиш кунед (масалан {{client_full_name}} бояд пурра ва бе фосила бошад).`;
  }
  return err?.message || "Хатоги ҳангоми сохтани ҳуҷҷат";
}

export type TemplateCheck = { ok: true } | { ok: false; message: string };

/**
 * A template may be saved only when the documents built from it can still be filled:
 * a real Word file whose {{tags}} open and close the way the contract builder reads them.
 */
export function checkTemplateDocx(buffer: ArrayBuffer | Uint8Array): TemplateCheck {
  let zip: PizZip;
  try {
    zip = new PizZip(buffer);
  } catch {
    return { ok: false, message: "Файл ҳуҷҷати Word (.docx) нест" };
  }
  if (!zip.files["word/document.xml"]) return { ok: false, message: "Файл ҳуҷҷати Word (.docx) нест" };
  repairTemplateZip(zip);
  try {
    new Docxtemplater(zip, {
      delimiters: { start: "{{", end: "}}" },
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => "",
    });
  } catch (e) {
    return { ok: false, message: describeDocxError(e) };
  }
  return { ok: true };
}
