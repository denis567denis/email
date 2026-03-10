import { query } from './pool.js';
import type { ProcessedEmailData, CoefficientRow } from '../types.js';

export async function saveProcessedEmail(data: ProcessedEmailData): Promise<{ id: number }> {
  const {
    messageId,
    messageUid,
    fromAddress,
    subjectIncoming,
    extractedData,
    outcome,
    subjectOutgoing,
    estimateFilename,
    rejectionReason,
  } = data;

  const params = [
    messageId || null,
    messageUid ?? null,
    fromAddress || null,
    subjectIncoming || null,
    extractedData ? JSON.stringify(extractedData) : null,
    outcome || null,
    subjectOutgoing || null,
    estimateFilename || null,
    rejectionReason || null,
  ];

  if (messageId != null && String(messageId).trim() !== '') {
    const res = await query(
      `INSERT INTO processed_emails (
        message_id, message_uid, from_address, subject_incoming,
        extracted_data, outcome, subject_outgoing, estimate_filename, rejection_reason, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
      ON CONFLICT (message_id) DO UPDATE SET
        message_uid = EXCLUDED.message_uid,
        from_address = EXCLUDED.from_address,
        subject_incoming = EXCLUDED.subject_incoming,
        extracted_data = EXCLUDED.extracted_data,
        outcome = EXCLUDED.outcome,
        subject_outgoing = EXCLUDED.subject_outgoing,
        estimate_filename = EXCLUDED.estimate_filename,
        rejection_reason = EXCLUDED.rejection_reason,
        updated_at = NOW()
      RETURNING id`,
      params
    );
    return res.rows[0] as { id: number };
  }

  if (messageUid != null) {
    const res = await query(
      `INSERT INTO processed_emails (
        message_id, message_uid, from_address, subject_incoming,
        extracted_data, outcome, subject_outgoing, estimate_filename, rejection_reason, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
      ON CONFLICT (message_uid) DO UPDATE SET
        message_id = EXCLUDED.message_id,
        from_address = EXCLUDED.from_address,
        subject_incoming = EXCLUDED.subject_incoming,
        extracted_data = EXCLUDED.extracted_data,
        outcome = EXCLUDED.outcome,
        subject_outgoing = EXCLUDED.subject_outgoing,
        estimate_filename = EXCLUDED.estimate_filename,
        rejection_reason = EXCLUDED.rejection_reason,
        updated_at = NOW()
      RETURNING id`,
      params
    );
    return res.rows[0] as { id: number };
  }

  const res = await query(
    `INSERT INTO processed_emails (
      message_id, message_uid, from_address, subject_incoming,
      extracted_data, outcome, subject_outgoing, estimate_filename, rejection_reason, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
    RETURNING id`,
    params
  );
  return res.rows[0] as { id: number };
}

export async function findByMessageId(messageId: string): Promise<Record<string, unknown> | null> {
  const res = await query('SELECT * FROM processed_emails WHERE message_id = $1', [messageId]);
  return (res.rows[0] as Record<string, unknown>) || null;
}

export async function findByMessageUid(uid: number): Promise<Record<string, unknown> | null> {
  const res = await query('SELECT * FROM processed_emails WHERE message_uid = $1', [uid]);
  return (res.rows[0] as Record<string, unknown>) || null;
}

export async function getNextOutgoingNumber(): Promise<number | null> {
  const res = await query(
    `SELECT COALESCE(MAX(
      CAST(NULLIF(TRIM(REGEXP_REPLACE(estimate_filename, '[^0-9]', '', 'g')), '') AS INT)
    ), 0) + 1 AS next_num FROM processed_emails WHERE estimate_filename IS NOT NULL AND estimate_filename != ''`
  );
  const next = res.rows[0]?.next_num;
  return next != null ? Number(next) : null;
}

export async function getCoefficients(): Promise<CoefficientRow[]> {
  const res = await query('SELECT region, city, coefficient FROM coefficient ORDER BY region');
  return res.rows as CoefficientRow[];
}

export async function saveCoefficients(rows: CoefficientRow[]): Promise<void> {
  await query('TRUNCATE coefficient');
  for (const row of rows) {
    await query(
      'INSERT INTO coefficient (region, city, coefficient) VALUES ($1, $2, $3) ON CONFLICT (region) DO UPDATE SET city = $2, coefficient = $3',
      [row.region, row.city || null, row.coefficient]
    );
  }
}
