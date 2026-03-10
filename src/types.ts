/** Результат извлечения данных ИИ из письма и ТЗ */
export interface ExtractedEstimateData {
  region?: string;
  city?: string;
  tender_type?: string;
  indoor_area?: number | null;
  territory_area?: number | null;
  procurement_link?: string | null;
  service_period_months?: number;
  initial_price?: number;
  paper_towels?: boolean;
  positions?: PositionData[];
}

export interface PositionData {
  type?: string;
  address?: string;
  areas?: number[];
  schedule_text?: string;
  frequency_per_week?: number;
  cleanings_per_day?: number;
  territory_area?: number;
  indoor_area?: number;
}

export interface CoefficientRow {
  region: string;
  city?: string | null;
  coefficient: number;
}

export interface StaffRow {
  type: string;
  address: string;
  count: number;
  hoursPerDay: number;
  hoursPerWeek: number;
}

export interface ProcessedEmailData {
  messageId?: string | null;
  messageUid?: number | null;
  fromAddress?: string | null;
  subjectIncoming?: string | null;
  extractedData?: ExtractedEstimateData | null;
  outcome?: string | null;
  subjectOutgoing?: string | null;
  estimateFilename?: string | null;
  rejectionReason?: string | null;
}

export interface FetchedEmail {
  uid: number;
  messageId?: string;
  from: string;
  fromAddress: string;
  subject: string;
  text: string;
  html: string;
  attachments: { filename: string; content: Buffer }[];
}

export interface SendReplyOptions {
  to: string;
  subject: string;
  text: string;
  replyToMessageId?: string;
  attachments?: { filename: string; content: Buffer }[];
}
