import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';

// Configure PDF.js worker
if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.mjs',
    import.meta.url
  ).toString();
}

export async function parseFileToText(file: File): Promise<string> {
  const fileName = file.name.toLowerCase();

  // 1. Plain Text, Markdown, CSV, JSON
  if (
    fileName.endsWith('.txt') ||
    fileName.endsWith('.md') ||
    fileName.endsWith('.json') ||
    fileName.endsWith('.csv') ||
    file.type.startsWith('text/')
  ) {
    return await file.text();
  }

  // 2. Word Document (.docx)
  if (fileName.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const arrayBuffer = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer });
    const text = res.value.trim();
    if (!text) {
      throw new Error('The DOCX document appeared to be empty.');
    }
    return text;
  }

  // 3. PDF (.pdf)
  if (fileName.endsWith('.pdf') || file.type === 'application/pdf') {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdfDoc = await loadingTask.promise;
    const numPages = pdfDoc.numPages;
    const textPieces: string[] = [];

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item: any) => item.str || '')
        .join(' ');
      if (pageText.trim()) {
        textPieces.push(pageText.trim());
      }
    }

    const fullText = textPieces.join('\n\n');
    if (!fullText.trim()) {
      throw new Error('Could not extract readable text from this PDF (it might be scanned/image-only).');
    }
    return fullText;
  }

  // Fallback try reading as text
  try {
    const fallbackText = await file.text();
    if (fallbackText && fallbackText.length > 10) {
      return fallbackText;
    }
  } catch {
    // Ignore fallback failure
  }

  throw new Error(`Unsupported file type: ${file.name}. Please upload PDF, DOCX, or TXT.`);
}
