import type { ExtractedEstimateData } from '../types.js';

export type OutcomeType = 'ready' | 'over_budget' | 'not_criteria' | 'error' | 'unknown';

export interface ReplyTemplateParams {
  outcome: OutcomeType;
  outgoingNumber: string;
  data?: ExtractedEstimateData | null;
  rejectionReason?: string | null;
}

function formatArea(v: number | null | undefined): string {
  if (v == null || Number.isNaN(Number(v))) return 'не указана';
  return `${v} кв.м.`;
}

function formatMoney(v: number | undefined): string {
  if (v == null || Number.isNaN(Number(v))) return 'не указана';
  return Number(v).toLocaleString('ru-RU') + ' руб.';
}

/**
 * Формирует текст ответного письма по результату обработки.
 */
export function buildReplyText(params: ReplyTemplateParams): string {
  const { outcome, outgoingNumber, data, rejectionReason } = params;
  const lines: string[] = [];

  lines.push('Добрый день!');
  lines.push('');

  switch (outcome) {
    case 'ready':
      lines.push(`Смета по Вашему запросу готова.`);
      lines.push(`Во вложении: Смета исх. ${outgoingNumber}.xlsx`);
      lines.push('');
      lines.push('Результат: СМЕТА ГОТОВА.');
      lines.push('Процент снижения положительный — участие в тендере целесообразно.');
      break;

    case 'over_budget':
      lines.push(`Смета по Вашему запросу сформирована.`);
      lines.push(`Во вложении: Смета исх. ${outgoingNumber}.xlsx`);
      lines.push('');
      lines.push('Результат: СМЕТА НЕ ПРОХОДИТ ПО БЮДЖЕТУ.');
      lines.push('Процент снижения отрицательный — стоимость услуг превышает НМЦК.');
      break;

    case 'not_criteria':
      lines.push('Ваш запрос рассмотрен.');
      lines.push('');
      lines.push('Результат: НЕ ПОДХОДИТ ПО КРИТЕРИЯМ.');
      if (rejectionReason) {
        lines.push(`Причина: ${rejectionReason}`);
      }
      lines.push('');
      if (outgoingNumber) {
        // Смета построена (нет минус-слов), но критерии не выполнены — прикладываем файл
        lines.push(`Смета сформирована для ознакомления: Смета исх. ${outgoingNumber}.xlsx`);
      } else {
        // Минус-слова — смета не строится вообще
        lines.push('Смета по данному запросу не формируется.');
      }
      break;

    case 'error':
      lines.push('При обработке Вашего запроса произошла техническая ошибка.');
      lines.push('Пожалуйста, повторите запрос позднее или свяжитесь с нами напрямую.');
      break;

    default:
      lines.push(`Ваш запрос обработан.`);
      if (outgoingNumber) {
        lines.push(`Во вложении: Смета исх. ${outgoingNumber}.xlsx`);
      }
  }

  if (data && outcome !== 'error') {
    lines.push('');
    lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    lines.push('ДАННЫЕ ПО ЗАПРОСУ:');
    lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

    if (data.region)
      lines.push(`  Регион:                    ${data.region}`);
    if (data.city)
      lines.push(`  Город:                     ${data.city}`);
    if (data.tender_type)
      lines.push(`  Тип тендера:               ${data.tender_type}`);

    lines.push(`  Площадь внутр. помещений:  ${formatArea(data.indoor_area)}`);

    if (data.territory_area != null)
      lines.push(`  Площадь прил. территории:  ${formatArea(data.territory_area)}`);

    lines.push(`  Срок оказания услуг:        ${data.service_period_months ?? '—'} мес.`);
    lines.push(`  НМЦК:                       ${formatMoney(data.initial_price)}`);
    lines.push(`  Ссылка на закупку:          ${data.procurement_link ?? 'не найдена ссылка'}`);
    lines.push(`  Бумажные полотенца:         ${data.paper_towels ? 'Да' : 'Нет'}`);

    if (Array.isArray(data.positions) && data.positions.length > 0) {
      lines.push(`  Адресов / объектов:         ${data.positions.length}`);
    }

    lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  }

  lines.push('');
  lines.push('С уважением,');
  lines.push('Агент расчёта смет');

  return lines.join('\n');
}
