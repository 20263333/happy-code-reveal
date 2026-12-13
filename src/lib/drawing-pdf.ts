/** PDF reading is browser-only, bounded and local; no document is sent to a provider. */
export async function drawingPdfText(file: File): Promise<{ text: string; truncated: boolean }> {
  if (file.size > 20 * 1024 * 1024) throw new Error('Файл слишком большой');
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    let text = '';
    for (let i = 1; i <= Math.min(doc.numPages, 100); i++) {
      const page = await doc.getPage(i), content = await page.getTextContent();
      text += content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('') + '\n';
      if (text.length > 2_000_000) return { text: text.slice(0, 2_000_000), truncated: true };
    }
    return { text, truncated: doc.numPages > 100 };
  } finally { await task.destroy(); }
}
