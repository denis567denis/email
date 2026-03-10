import mammoth from 'mammoth';

async function extractPdfText(buffer: Buffer): Promise<string> {
  const pdfParse = (await import('pdf-parse')).default as (buf: Buffer) => Promise<{ text?: string }>;
  const data = await pdfParse(buffer);
  return data?.text || '';
}

export async function extractTextFromAttachment(buffer: Buffer, filename = ''): Promise<string> {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  if (ext === 'docx' || ext === 'doc') {
    const result = await mammoth.extractRawText({ buffer });
    return result.value || '';
  }
  if (ext === 'pdf') {
    return extractPdfText(buffer);
  }
  if (ext === 'txt' || ext === '') {
    return buffer.toString('utf-8');
  }
  return '';
}

export async function extractTextFromAttachments(
  attachments: { filename: string; content: Buffer }[] | undefined
): Promise<string> {
  const parts: string[] = [];
  for (const att of attachments || []) {
    try {
      const text = await extractTextFromAttachment(att.content, att.filename);
      if (text.trim()) parts.push(`[Файл: ${att.filename}]\n${text}`);
    } catch {
      parts.push(`[Файл: ${att.filename} - не удалось извлечь текст]`);
    }
  }
  return parts.join('\n\n');
}
