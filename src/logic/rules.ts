import { config } from '../config.js';
import type { ExtractedEstimateData, PositionData, StaffRow } from '../types.js';

const MINUS_WORDS = config.defaults.MINUS_WORDS;
const MIN_SERVICE_PERIOD_MONTHS = config.defaults.MIN_SERVICE_PERIOD_MONTHS;
const HOURS_PER_DAY = config.defaults.HOURS_PER_DAY_PER_EMPLOYEE;
const SQM_PER_HOUR_INDOOR = config.defaults.SQM_PER_HOUR_INDOOR;
const SQM_PER_HOUR_OUTDOOR = config.defaults.SQM_PER_HOUR_OUTDOOR;

export function hasMinusWords(text: string | undefined | null): boolean {
  if (!text || typeof text !== 'string') return false;
  const lower = text.toLowerCase();
  return MINUS_WORDS.some((word) => lower.includes(word.toLowerCase()));
}

export function isServicePeriodValid(months: unknown): boolean {
  const m = Number(months);
  return !Number.isNaN(m) && m >= MIN_SERVICE_PERIOD_MONTHS;
}

export function hasIndoorArea(data: ExtractedEstimateData | null | undefined): boolean {
  const v = data?.indoor_area;
  if (v == null) return false;
  const n = Number(v);
  return !Number.isNaN(n) && n > 0;
}

/** Норматив кв.м/ч по типу сотрудника */
function sqmPerHour(type: string): number {
  return (type || '').toLowerCase().includes('дворник')
    ? SQM_PER_HOUR_OUTDOOR
    : SQM_PER_HOUR_INDOOR;
}

/**
 * Рассчитать количество сотрудников и часов по позициям ТЗ.
 *
 * Правила из задания:
 * - На каждый адрес не менее 1 уборщицы для внутренней уборки
 * - Отдельный дворник на каждый адрес, если есть прилегающая территория
 * - Один сотрудник не может убирать несколько адресов
 * - Один сотрудник работает не более 8 часов в день
 * - Расчёт ведётся только от площади (норматив: 100 м²/ч для помещений, 200 м²/ч для территории)
 * - График берётся из ТЗ (дней в неделю)
 */
export function calculateStaff(
  positions: PositionData[] | undefined,
  totalTerritoryArea?: number | null,
): StaffRow[] {
  if (!Array.isArray(positions) || positions.length === 0) return [];

  // Разделяем позиции на уборщиц и дворников (как их создаёт ИИ)
  const cleanerPositions = positions.filter(
    (p) => !(p.type || '').toLowerCase().includes('дворник'),
  );
  const dvornikPositions = positions.filter((p) =>
    (p.type || '').toLowerCase().includes('дворник'),
  );

  // Если территория есть в общих данных, но ИИ не создал позиции Дворника —
  // распределяем территорию поровну по всем адресам уборщиц
  const hasTerritory = (totalTerritoryArea ?? 0) > 0;
  const needFallbackDvornik =
    hasTerritory && dvornikPositions.length === 0 && cleanerPositions.length > 0;
  const territoryPerAddress = needFallbackDvornik
    ? Math.round(((totalTerritoryArea ?? 0) / cleanerPositions.length) * 10) / 10
    : 0;

  const rows: StaffRow[] = [];

  const processPosition = (pos: PositionData): void => {
    const areas = Array.isArray(pos.areas)
      ? pos.areas
      : ([pos.indoor_area].filter(Boolean) as number[]);
    const totalSqm = areas.reduce((s, a) => s + Number(a), 0);
    if (totalSqm <= 0) return;

    const daysPerWeek = Math.min(Number(pos.frequency_per_week) || 5, 7);
    const norm = sqmPerHour(pos.type || '');

    // Время на одну уборку (часов)
    const hoursPerCleaning = totalSqm / norm;

    // Кол-во сотрудников: ceil(часов/8), минимум 1
    const count = Math.max(1, Math.ceil(hoursPerCleaning / HOURS_PER_DAY));

    // Часов на 1 сотрудника в день
    const hoursPerDay = Math.round((hoursPerCleaning / count) * 10) / 10;

    // Часов на 1 сотрудника в неделю
    const hoursPerWeek = Math.round(hoursPerDay * daysPerWeek * 10) / 10;

    rows.push({
      type: pos.type || 'Уборщица-клинер',
      address: pos.address || '',
      count,
      hoursPerDay,
      hoursPerWeek,
    });
  };

  // Обработать все позиции уборщиц
  for (const pos of cleanerPositions) {
    processPosition(pos);

    // Fallback: добавить дворника на этот адрес, если ИИ не создал
    if (needFallbackDvornik && territoryPerAddress > 0) {
      const daysPerWeek = Math.min(Number(pos.frequency_per_week) || 5, 7);
      const terrHoursPerCleaning = territoryPerAddress / SQM_PER_HOUR_OUTDOOR;
      const count = Math.max(1, Math.ceil(terrHoursPerCleaning / HOURS_PER_DAY));
      const hoursPerDay = Math.round((terrHoursPerCleaning / count) * 10) / 10;
      const hoursPerWeek = Math.round(hoursPerDay * daysPerWeek * 10) / 10;
      rows.push({
        type: 'Дворник',
        address: pos.address || '',
        count,
        hoursPerDay,
        hoursPerWeek,
      });
    }
  }

  // Обработать позиции дворников (если ИИ их создал явно)
  for (const pos of dvornikPositions) {
    processPosition(pos);
  }

  return rows;
}

export interface OutcomeParams {
  reductionPercent: number;
  servicePeriodMonths?: number;
  minusWords?: boolean;
  hasIndoorArea?: boolean;
}

export interface OutcomeResult {
  outcome: string;
  subjectSuffix: string;
}

export function getOutcome(params: OutcomeParams): OutcomeResult {
  const { reductionPercent, servicePeriodMonths, minusWords, hasIndoorArea } = params;

  if (minusWords || !hasIndoorArea || !isServicePeriodValid(servicePeriodMonths)) {
    return { outcome: 'not_criteria', subjectSuffix: 'Не подходит по критериям' };
  }

  const percent = Number(reductionPercent);
  if (percent > 0) {
    return { outcome: 'ready', subjectSuffix: 'Смета готова' };
  }
  if (percent < 0) {
    return { outcome: 'over_budget', subjectSuffix: 'смета не проходит по бюджету' };
  }

  return { outcome: 'unknown', subjectSuffix: 'Смета' };
}

export default {
  hasMinusWords,
  isServicePeriodValid,
  hasIndoorArea,
  calculateStaff,
  getOutcome,
};
