import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedExamUpload {
  fileName: string;
  fileType: 'pdf' | 'image';
  pageCount: number;
  extractedText: string;
  pageImagesBase64: string[];
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片文件失败'));
    reader.readAsDataURL(file);
  });
}

/**
 * 解析上传的体检报告（PDF 同时提取文本层 + 渲染前 4 页图像供 VLM 识别；图片直接转为 Base64 Data URL）
 */
export async function parseUploadedExamFile(file: File): Promise<ParsedExamUpload> {
  const lower = file.name.toLowerCase();
  const isImage =
    file.type.startsWith('image/') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp');

  if (isImage) {
    const dataUrl = await readFileAsDataUrl(file);
    return {
      fileName: file.name,
      fileType: 'image',
      pageCount: 1,
      extractedText: '',
      pageImagesBase64: [dataUrl],
    };
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  const textChunks: string[] = [];
  const pageImagesBase64: string[] = [];

  for (let p = 1; p <= pageCount; p += 1) {
    const page = await pdf.getPage(p);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (pageText) {
      textChunks.push(`【第 ${p} 页】${pageText}`);
    }

    // 仅渲染前 4 页给多模态视觉模型，兼顾清晰度与 Token 体积
    if (p <= 4 && typeof document !== 'undefined') {
      const viewport = page.getViewport({ scale: 1.35 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        pageImagesBase64.push(canvas.toDataURL('image/jpeg', 0.82));
      }
    }
  }

  return {
    fileName: file.name,
    fileType: 'pdf',
    pageCount,
    extractedText: textChunks.join('\n'),
    pageImagesBase64,
  };
}
