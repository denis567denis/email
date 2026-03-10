import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { config } from '../config.js';
import type { FetchedEmail } from '../types.js';

export interface FetchOptions {
  markSeen?: boolean;
}

export async function fetchUnreadEmails(options: FetchOptions = {}): Promise<FetchedEmail[]> {
  const { markSeen = false } = options;
  const client = new ImapFlow({
    host: config.imap.host,
    port: config.imap.port,
    secure: config.imap.tls,
    auth: {
      user: config.imap.user,
      pass: config.imap.password,
    },
    logger: false,
  });

  const messages: FetchedEmail[] = [];
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uids = await client.search({ seen: false }, { uid: true });
      const uidList = Array.isArray(uids) ? uids : [];
      for (const uid of uidList) {
        const msg = await client.fetchOne(uid, { source: true, uid: true }, { uid: true });
        if (!msg || typeof msg === 'boolean') continue;
        const raw = msg.source as Buffer | undefined;
        const parsed = await simpleParser(raw ?? Buffer.from(''));
        const text = parsed.text || '';
        const html = parsed.html || '';
        const attachments = (parsed.attachments || [])
          .filter((a: { content?: unknown }) => a.content != null)
          .map((a: { filename?: string; content: Buffer }) => ({
            filename: (a.filename || 'attachment').replace(/\0/g, ''),
            content: Buffer.isBuffer(a.content) ? a.content : Buffer.from(String(a.content)),
          }));
        const msgUid = typeof msg.uid === 'number' ? msg.uid : uid;
        messages.push({
          uid: msgUid,
          messageId: parsed.messageId ?? undefined,
          from: parsed.from?.text || '',
          fromAddress: parsed.from?.value?.[0]?.address || '',
          subject: parsed.subject || '',
          text,
          html,
          attachments,
        });
        if (markSeen) {
          await client.messageFlagsAdd({ uid }, ['\\Seen']);
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout();
  }
  return messages;
}

export default { fetchUnreadEmails };
