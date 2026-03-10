-- Таблицы для агента обработки писем и смет

CREATE TABLE IF NOT EXISTS coefficient (
  id SERIAL PRIMARY KEY,
  region VARCHAR(255) NOT NULL UNIQUE,
  city VARCHAR(255),
  coefficient NUMERIC(10, 4) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS processed_emails (
  id SERIAL PRIMARY KEY,
  message_id VARCHAR(512) UNIQUE,
  message_uid BIGINT,
  from_address VARCHAR(512),
  subject_incoming VARCHAR(1024),
  received_at TIMESTAMPTZ DEFAULT NOW(),
  extracted_data JSONB,
  outcome VARCHAR(64),
  subject_outgoing VARCHAR(1024),
  estimate_filename VARCHAR(512),
  rejection_reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_processed_emails_uid_unique ON processed_emails(message_uid) WHERE message_uid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_processed_emails_message_id ON processed_emails(message_id) WHERE message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_processed_emails_uid ON processed_emails(message_uid);
CREATE INDEX IF NOT EXISTS idx_processed_emails_received ON processed_emails(received_at DESC);

COMMENT ON TABLE coefficient IS 'Коэффициенты по регионам из файла Кэф';
COMMENT ON TABLE processed_emails IS 'Обработанные входящие письма и результат (тема ответа, файл сметы)';
