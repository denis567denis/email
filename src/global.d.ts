declare module 'mailparser' {
  import type { Readable } from 'stream';
  export function simpleParser(
    source: Buffer | Readable,
    options?: unknown
  ): Promise<{
    text?: string;
    html?: string;
    subject?: string;
    messageId?: string;
    from?: { text?: string; value?: { address?: string }[] };
    attachments?: { filename?: string; content: Buffer }[];
  }>;
}

declare module 'pdf-parse' {
  function pdfParse(buffer: Buffer): Promise<{ text?: string; numpages?: number }>;
  export default pdfParse;
}
