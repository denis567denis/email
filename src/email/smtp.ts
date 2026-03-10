import { Resend } from 'resend';
import { config } from '../config.js';
import type { SendReplyOptions } from '../types.js';

let resend: Resend | null = null;

function getResend(): Resend {
  if (!resend) {
    console.log(`[SMTP] Resend инициализирован, from: ${config.smtp.user}`);
    resend = new Resend(config.resendApiKey);
  }
  return resend;
}

export async function sendReply({
  to,
  subject,
  text,
  replyToMessageId,
  attachments = [],
}: SendReplyOptions): Promise<{ id: string }> {
  const client = getResend();

  const toNormalized = to.trim().toLowerCase();
  console.log(`[SMTP] Отправка → ${toNormalized} | Тема: "${subject}" | Вложений: ${attachments.length}`);

  const { data, error } = await client.emails.send({
    from: config.smtp.user,
    to: toNormalized,
    subject,
    text,
    headers: replyToMessageId ? { 'In-Reply-To': replyToMessageId } : undefined,
    attachments: attachments.map((a) => ({
      filename: a.filename,
      content: a.content,
    })),
  });

  if (error) {
    throw new Error(`Resend error: ${error.message}`);
  }

  console.log(`[SMTP] Отправлено. Id: ${data?.id}`);
  return { id: data?.id ?? '' };
}

export default { sendReply };
