import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const defaults = {
  SERVICE_PERIOD_MONTHS: 12,
  INITIAL_PRICE_NMCK: 10_000_000,
  PROCUREMENT_LINK_NOT_FOUND: 'не найдена ссылка',
  MIN_SERVICE_PERIOD_MONTHS: 6,
  MINUS_WORDS: ['Поломоечная', 'Альпинист', 'Гардеробщик'],
  HOURS_PER_DAY_PER_EMPLOYEE: 8,
  SQM_PER_HOUR_INDOOR: 100,
  SQM_PER_HOUR_OUTDOOR: 200,
} as const;

export const config = {
  resendApiKey: process.env.RESEND_API_KEY || '',
  brevoApiKey: process.env.BREVO_API_KEY || '',
  imap: {
    user: process.env.IMAP_USER || '',
    password: process.env.IMAP_PASSWORD || '',
    host: process.env.IMAP_HOST || 'imap.mail.ru',
    port: parseInt(process.env.IMAP_PORT || '993', 10),
    tls: process.env.IMAP_TLS !== 'false',
  },
  smtp: {
    user: process.env.SMTP_USER || process.env.IMAP_USER || '',
    password: process.env.SMTP_PASSWORD || process.env.IMAP_PASSWORD || '',
    host: process.env.SMTP_HOST || 'smtp.mail.ru',
    port: parseInt(process.env.SMTP_PORT || '465', 10),
    secure: process.env.SMTP_SECURE !== 'false',
  },
  database: {
    url: process.env.DATABASE_URL || 'postgres://estimate:estimate_secret@localhost:5432/estimates',
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  },
  paths: {
    coefficients: process.env.PATH_COEFFICIENTS_XLSX || 'Кэф (1).xlsx',
    template: process.env.PATH_ESTIMATE_TEMPLATE_XLSX || 'Копия Для ИИ (СМЕТА) (1).xlsx',
    outputDir: process.env.OUTPUT_DIR || './output',
  },
  outgoingNumberStart: parseInt(process.env.OUTGOING_NUMBER_START || '171457', 10),
  defaults,
};

export default config;
