import path from 'path';
import fs from 'fs/promises';
import { config } from './config.js';
import { fetchUnreadEmails } from './email/imap.js';
import { sendReply } from './email/smtp.js';
import { extractTextFromAttachments } from './utils/attachments.js';
import { extractEstimateData } from './ai/extract.js';
import { loadCoefficients, buildEstimate } from './excel/estimate.js';
import {
  saveProcessedEmail,
  findByMessageId,
  findByMessageUid,
  getNextOutgoingNumber,
  getCoefficients,
  saveCoefficients,
} from './db/emails.js';
import {
  hasMinusWords,
  hasIndoorArea,
  isServicePeriodValid,
  calculateStaff,
  getOutcome,
} from './logic/rules.js';
import type { FetchedEmail, ExtractedEstimateData, CoefficientRow } from './types.js';
import { buildReplyText } from './email/replyTemplate.js';
import type { OutcomeType } from './email/replyTemplate.js';

const isOnce = process.argv.includes('--once');

async function ensureCoefficientsInDb(): Promise<CoefficientRow[]> {
  let rows = await getCoefficients();
  if (rows.length === 0) {
    try {
      rows = await loadCoefficients();
      if (rows.length > 0) await saveCoefficients(rows);
    } catch (e) {
      console.warn('Не удалось загрузить коэффициенты из Excel:', (e as Error).message);
    }
  }
  return rows;
}

export async function processOneEmail(email: FetchedEmail): Promise<void> {
  const { uid, messageId, fromAddress, subject: subjectIncoming, text: letterText, attachments } = email;

  const alreadyProcessed = messageId
    ? await findByMessageId(messageId)
    : await findByMessageUid(uid);
  if (alreadyProcessed) {
    console.log('Письмо уже обработано:', messageId ?? `uid=${uid}`);
    return;
  }

  console.log(`[ПИСЬМО] От: ${fromAddress} | Тема: "${subjectIncoming}" | Вложений: ${attachments.length}`);

  let attachmentText = '';
  try {
    if (attachments.length > 0) {
      console.log(`[ВЛОЖЕНИЯ] Извлекаю текст из ${attachments.length} файл(ов): ${attachments.map(a => a.filename).join(', ')}`);
    }
    attachmentText = await extractTextFromAttachments(attachments);
    if (attachmentText) console.log(`[ВЛОЖЕНИЯ] Извлечено ${attachmentText.length} символов`);
  } catch (e) {
    console.warn('Ошибка извлечения текста из вложений:', (e as Error).message);
  }

  let data: ExtractedEstimateData;
  try {
    console.log(`[ИИ] Отправляю запрос к Gemini (модель: ${config.gemini.model})...`);
    data = await extractEstimateData(letterText, attachmentText);
    console.log(`[ИИ] Данные получены: регион="${data.region}", город="${data.city}", площадь=${data.indoor_area}м², срок=${data.service_period_months}мес., НМЦК=${data.initial_price}руб.`);
  } catch (e) {
    console.error('Ошибка ИИ при извлечении данных:', e);
    await saveProcessedEmail({
      messageId: messageId ?? null,
      messageUid: uid,
      fromAddress,
      subjectIncoming,
      extractedData: null,
      outcome: 'error',
      subjectOutgoing: null,
      estimateFilename: null,
      rejectionReason: (e as Error).message,
    });
    return;
  }

  const minusWords = hasMinusWords(letterText + '\n' + attachmentText);
  const validPeriod = isServicePeriodValid(data.service_period_months);
  const hasIndoor = hasIndoorArea(data);
  console.log(`[ПРОВЕРКИ] Минус-слова: ${minusWords}, Площадь найдена: ${hasIndoor}, Срок валидный: ${validPeriod}`);

  let coefficients = await getCoefficients();
  if (coefficients.length === 0) coefficients = await ensureCoefficientsInDb();

  const staffRows = calculateStaff(data.positions ?? [], data.territory_area);

  let estimatePath: string | null = null;
  let reductionPercent = NaN;
  let outcome: OutcomeType = 'not_criteria';
  let subjectSuffix = 'Не подходит по критериям';
  let rejectionReason: string | null = null;

  // Минус-слова блокируют построение сметы полностью (п.4 задания)
  // При period < 6 или нет indoor_area — смета ВСЁ РАВНО строится и прикладывается,
  // но тема/итог = "Не подходит по критериям"
  if (minusWords) {
    rejectionReason = 'Минус-слово в тексте (Поломоечная / Альпинист / Гардеробщик)';
  } else if (!hasIndoor) {
    rejectionReason = 'Площадь внутренних помещений не найдена';
  } else if (!validPeriod) {
    rejectionReason = `Срок оказания услуг менее 6 месяцев (${data.service_period_months ?? '—'} мес.)`;
  }

  if (!minusWords) {
    // Смета строится всегда при отсутствии минус-слов
    try {
      console.log(`[СМЕТА] Строю смету... Сотрудников: ${staffRows.length}`);
      const nextNum = await getNextOutgoingNumber();
      const num = Math.max(nextNum ?? 0, config.outgoingNumberStart);
      const estimateFilename = `Смета исх. ${num}.xlsx`;
      const result = await buildEstimate(data, coefficients, staffRows, estimateFilename);
      estimatePath = result.path;
      reductionPercent = result.reductionPercent;
      console.log(`[СМЕТА] Готова: ${path.basename(estimatePath)}, C15=${reductionPercent}%`);

      if (!hasIndoor || !validPeriod) {
        // Критерии не выполнены — смета есть, но тема «Не подходит по критериям»
        outcome = 'not_criteria';
        subjectSuffix = 'Не подходит по критериям';
      } else {
        const outcomeResult = getOutcome({
          reductionPercent,
          servicePeriodMonths: data.service_period_months,
          minusWords: false,
          hasIndoorArea: true,
        });
        outcome = outcomeResult.outcome as OutcomeType;
        subjectSuffix = outcomeResult.subjectSuffix;
      }
    } catch (e) {
      console.error('Ошибка сборки сметы:', e);
      outcome = 'error';
      subjectSuffix = 'Ошибка формирования сметы';
    }
  }

  const outgoingNumber = estimatePath ? path.basename(estimatePath).replace(/\D/g, '') || '' : '';
  const subjectOutgoing = outgoingNumber
    ? `Смета исх. ${outgoingNumber} — ${subjectSuffix}`
    : subjectSuffix;

  await saveProcessedEmail({
    messageId: messageId ?? null,
    messageUid: uid,
    fromAddress,
    subjectIncoming,
    extractedData: data,
    outcome,
    subjectOutgoing,
    estimateFilename: estimatePath ? path.basename(estimatePath) : null,
    rejectionReason,
  });

  const replyText = buildReplyText({
    outcome,
    outgoingNumber,
    data,
    rejectionReason,
  });

  const attachmentsToSend: { filename: string; content: Buffer }[] = [];
  if (estimatePath) {
    try {
      const buf = await fs.readFile(estimatePath);
      attachmentsToSend.push({ filename: path.basename(estimatePath), content: buf });
    } catch (e) {
      console.warn('Не удалось прочитать файл сметы для отправки:', (e as Error).message);
    }
  }

  const toAddress = (fromAddress || '').trim();
  if (!toAddress) {
    console.error('Не указан адрес отправителя (from), ответ не отправлен. UID:', uid);
    return;
  }

  try {
    await sendReply({
      to: toAddress,
      subject: subjectOutgoing,
      text: replyText,
      replyToMessageId: messageId,
      attachments: attachmentsToSend,
    });
    console.log('Ответ отправлен:', toAddress, subjectOutgoing);
  } catch (e) {
    console.error('Ошибка отправки ответа:', e);
  }
}

export async function runWorker(): Promise<void> {
  try {
    await ensureCoefficientsInDb();

    console.log(`[IMAP] Подключаюсь к ${config.imap.host}:${config.imap.port}...`);
    const emails = await fetchUnreadEmails({ markSeen: true });
    console.log(`[IMAP] Новых писем: ${emails.length}`);

    for (const email of emails) {
      try {
        await processOneEmail(email);
      } catch (e) {
        console.error('Ошибка обработки письма', email?.messageId ?? email?.uid, e);
      }
    }
  } catch (e) {
    console.error('Ошибка цикла воркера (почта/БД):', e);
  }
}

async function main(): Promise<void> {
  if (isOnce) {
    await runWorker();
    process.exit(0);
  }

  const intervalMinutes = 5;
  console.log(`Запуск воркера: проверка почты каждые ${intervalMinutes} мин.`);
  await runWorker();
  setInterval(runWorker, intervalMinutes * 60 * 1000);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
