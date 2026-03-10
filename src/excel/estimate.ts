import ExcelJS from 'exceljs';
import path from 'path';
import fs from 'fs/promises';
import { config } from '../config.js';
import type { ExtractedEstimateData, CoefficientRow, StaffRow } from '../types.js';

const INFO_ROW_MAP: Record<string, string> = {
  Регион: 'region',
  Город: 'city',
  Коэффициент: 'coefficient',
  'Площадь внутренних помещений': 'indoor_area',
  'Площадь прилегающей территории': 'territory_area',
  'Бумажные полотенца': 'paper_towels',
  'Срок оказания услуг (мес.)': 'service_period_months',
  НМЦК: 'initial_price',
  'Ссылка на закупку': 'procurement_link',
  'Комбинированный тип тендера': 'tender_type',
};

const SHEET_INFO = 'ИНФО';
const SHEET_PRICE = 'Прайс';
const SHEET_FOT = 'ФОТ';
const FOT_CELL_REDUCTION_PERCENT = 'C15';

export async function loadCoefficients(filePath?: string): Promise<CoefficientRow[]> {
  const p = filePath || path.resolve(process.cwd(), config.paths.coefficients);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(p);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const rows: CoefficientRow[] = [];
  const headerRow = sheet.getRow(1);
  let colRegion = 1,
    colCity = 2,
    colCoef = 3;
  headerRow.eachCell((cell, colNumber) => {
    const v = String(cell.value ?? '').trim().toLowerCase();
    if (v.includes('регион')) colRegion = colNumber;
    else if (v.includes('город')) colCity = colNumber;
    else if (v.includes('коэф') || v.includes('коэффициент')) colCoef = colNumber;
  });

  for (let r = 2; r <= (sheet.rowCount || 0); r++) {
    const regionRaw = sheet.getCell(r, colRegion).value;
    const region = regionRaw != null ? String(regionRaw).trim() : '';
    const coefVal = sheet.getCell(r, colCoef).value;
    if (!region) continue;
    const coefficient =
      typeof coefVal === 'number' ? coefVal : parseFloat(String(coefVal).replace(',', '.')) || 0;
    const cityRaw = sheet.getCell(r, colCity).value;
    rows.push({
      region,
      city: cityRaw != null ? String(cityRaw).trim() || null : null,
      coefficient,
    });
  }
  return rows;
}

export function fillInfoSheet(
  workbook: ExcelJS.Workbook,
  data: ExtractedEstimateData,
  coefficient = 1
): void {
  const sheet = workbook.getWorksheet(SHEET_INFO);
  if (!sheet) return;

  const valueByLabel: Record<string, string | number> = {
    Регион: data.region || '',
    Город: data.city || '',
    Коэффициент: coefficient,
    'Площадь внутренних помещений': data.indoor_area ?? '',
    'Площадь прилегающей территории': data.territory_area ?? '',
    'Бумажные полотенца': data.paper_towels ? 'Да' : 'Нет',
    'Срок оказания услуг (мес.)': data.service_period_months ?? '',
    НМЦК: data.initial_price ?? '',
    'Ссылка на закупку': data.procurement_link ?? '',
    'Комбинированный тип тендера': data.tender_type || '',
  };

  for (let r = 1; r <= 50; r++) {
    const labelRaw = sheet.getCell(r, 1).value;
    const label = labelRaw != null ? String(labelRaw).trim() : '';
    if (!label) continue;
    for (const key of Object.keys(INFO_ROW_MAP)) {
      if (label !== key) continue;
      const val = valueByLabel[key];
      if (val !== undefined) sheet.getCell(r, 2).value = val;
      break;
    }
  }
}

export function fillFOTFromPrice(
  workbook: ExcelJS.Workbook,
  staffRows: StaffRow[] = []
): void {
  const priceSheet = workbook.getWorksheet(SHEET_PRICE);
  const fotSheet = workbook.getWorksheet(SHEET_FOT);
  if (!priceSheet || !fotSheet) return;

  const maxRows = Math.max(priceSheet.rowCount || 0, 20);
  for (let r = 1; r <= maxRows; r++) {
    const row = priceSheet.getRow(r);
    const destRow = fotSheet.getRow(r);
    row.eachCell((cell, colNumber) => {
      destRow.getCell(colNumber).value = cell.value;
    });
  }

  if (staffRows.length > 0) {
    let startRow = maxRows + 2; // пустая строка-разделитель

    // Заголовок
    const headerRow = fotSheet.getRow(startRow++);
    headerRow.getCell(1).value = 'Должность';
    headerRow.getCell(2).value = 'Адрес';
    headerRow.getCell(3).value = 'Кол-во сотрудников';
    headerRow.getCell(4).value = 'Часов в день';
    headerRow.getCell(5).value = 'Часов в неделю';
    headerRow.font = { bold: true };

    // Данные
    for (const row of staffRows) {
      const destRow = fotSheet.getRow(startRow++);
      destRow.getCell(1).value = row.type;
      destRow.getCell(2).value = row.address;
      destRow.getCell(3).value = row.count;
      destRow.getCell(4).value = row.hoursPerDay;
      destRow.getCell(5).value = row.hoursPerWeek;
    }
  }
}

export function getReductionPercent(workbook: ExcelJS.Workbook): number {
  const sheet = workbook.getWorksheet(SHEET_FOT);
  if (!sheet) return NaN;
  const cell = sheet.getCell(FOT_CELL_REDUCTION_PERCENT);
  const v = cell.value;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return parseFloat(v.replace(',', '.')) || NaN;
  return NaN;
}

export async function buildEstimate(
  data: ExtractedEstimateData,
  coefficients: CoefficientRow[],
  staffRows: StaffRow[],
  outputFilename: string
): Promise<{ path: string; reductionPercent: number }> {
  const templatePath = path.resolve(process.cwd(), config.paths.template);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(templatePath);

  const coefRow = coefficients.find(
    (c) =>
      (c.region && data.region && c.region.toLowerCase() === data.region.toLowerCase()) ||
      (c.city && data.city && c.city?.toLowerCase() === data.city?.toLowerCase())
  );
  const coefficient = coefRow ? coefRow.coefficient : 1;

  fillInfoSheet(workbook, data, coefficient);
  fillFOTFromPrice(workbook, staffRows);

  const reductionPercent = getReductionPercent(workbook);

  const outDir = path.resolve(process.cwd(), config.paths.outputDir);
  await fs.mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, outputFilename);
  await workbook.xlsx.writeFile(outPath);

  return { path: outPath, reductionPercent };
}

export default {
  loadCoefficients,
  fillInfoSheet,
  fillFOTFromPrice,
  getReductionPercent,
  buildEstimate,
};
