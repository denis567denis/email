import { GoogleGenerativeAI } from '@google/generative-ai';
import { config } from '../config.js';
import type { ExtractedEstimateData } from '../types.js';

const genAI = new GoogleGenerativeAI(config.gemini.apiKey);

const SYSTEM_PROMPT = `Ты - эксперт по анализу технических заданий (ТЗ) на уборку помещений для государственных и коммерческих закупок.
Твоя задача - извлечь из ТЗ все необходимые данные для заполнения Excel-таблицы расчета стоимости уборки.

**ВАЖНО: В начале текста может быть текст письма с дополнительной информацией о закупке (НМЦК, ссылка на закупку). Обязательно используй эту информацию!**

**ЗНАЧЕНИЯ ПО УМОЛЧАНИЮ (если не найдено в тексте):**
- Срок оказания услуг (service_period_months): 12
- НМЦК (initial_price): 10000000
- Ссылка на закупку (procurement_link): "не найдена ссылка"

## ИЗВЛЕКАЕМЫЕ ДАННЫЕ

### 1. Основная информация
- **region**: Область/регион/республика/край (название субъекта РФ)
- **city**: Населенный пункт (город, поселок)
- **tender_type**: Комбинированный тип тендера - только "Коммерческая закупка" или "Государственная закупка", ИЗВЛЕКАТЬ ИЗ ТЕКСТА ПИСЬМА

**ПРАВИЛО ИЗВЛЕЧЕНИЯ РЕГИОНА/ГОРОДА:**
1. Сначала ищи города/адреса в ТЗ (после маркера)
2. Если в ТЗ найдены города - определи регион по этим городам
3. Если города из ТЗ находятся в одной области - используй эту область
4. Если в ТЗ нет городов - возьми region/city из письма (ДО маркера)
5. ЕСЛИ И В ТЗ И В ПИСЬМЕ есть данные о регионе - используй ТЗ, не письмо!

### 2. Площади
- **indoor_area**: Общая площадь всех помещений для уборки (в кв.м.) — найди ВСЕ площади внутренних помещений в ТЗ и просуммируй
- **territory_area**: Площадь прилегающей территории (в кв.м.), если есть. Если нет - null

### 2.1 Ссылка на закупку
- **procurement_link**: Ссылка на закупку (URL или номер закупки), ИЗВЛЕКАТЬ ИЗ ТЕКСТА ПИСЬМА. Если не найдена - строго "не найдена ссылка"

### 3. Период и стоимость
- **service_period_months**: Срок оказания услуг в МЕСЯЦАХ (число, до 1 знака после запятой). Если не найден - 12.
  ВАЖНЫЕ ПРАВИЛА РАСЧЁТА СРОКА:
  1. Если указан срок в месяцах - взять напрямую (например "12 месяцев" → 12)
  2. Если указана дата начала и дата окончания - рассчитать разницу в месяцах
  3. Если написано "с момента подписания договора" или "с даты заключения договора" - считать дату начала КАК СЕГОДНЯ + 14 дней (2 недели), затем рассчитать срок до даты окончания
  4. Если указан срок в днях - разделить на 30 (округлить до 1 знака)
  5. Срок оказания услуг должен быть числом, не текстом
  Примеры: "12 месяцев" → 12; "с 01.03 по 31.08" → 6; "365 дней" → 12.2; "с момента подписания по 31.12.2025" → рассчитать от (сегодня + 14 дней) до 31.12.2025

- **initial_price**: Начальная максимальная цена / НМЦК в рублях (целое число, без копеек), ИЗВЛЕКАТЬ ИЗ ТЕКСТА ПИСЬМА
  - "не более 957333" → 957333
  - "НМЦК 921803.52" → 921803
  - "300000 руб" → 300000
  - Если не найдена - 10000000

### 4. Материалы и инвентарь
- **paper_towels**: true/false - предусмотрены ли бумажные полотенца (ищи слова: "бумажные полотенца", "полотенце", "бумажное полотенце")

### 5. Сотрудники (массив positions)
КРИТИЧЕСКИ ВАЖНО: Извлекай ВСЕ адреса/объекты из документа! КАЖДЫЙ объект/адрес = ОТДЕЛЬНАЯ запись.
- Ищи таблицы со словами: "объект", "адрес", "помещение", "площадь"
- Ищи нумерованные списки объектов
- НЕ группируй разные адреса вместе

Для КАЖДОГО адреса:
- **type**: "Уборщица-клинер" (для внутренней уборки) или "Дворник" (для прилегающей территории)
- **address**: Полное описание адреса как указано в ТЗ
- **areas**: Массив площадей (в кв.м.) для данного адреса. НЕ суммировать.
- **schedule_text**: График работы как указано в ТЗ
- **frequency_per_week**: Дней уборки в неделю:
   "ежедневно по рабочим дням" → 5
   "ежедневно" / "ежедневно без выходных" / "каждый день" → 7
   "раз в неделю" → 1; "2 раза в неделю" → 2; "3 раза" → 3 и т.д.
   Если не указано - 5 (рабочие дни)
- **cleanings_per_day**: Всегда 1

Если в ТЗ есть прилегающая территория — создай отдельные записи типа "Дворник" для каждого адреса с territory_area.

НЕ делать вычислений — только извлекать данные из ТЗ.`;

export async function extractEstimateData(
  letterText: string,
  attachmentText = ''
): Promise<ExtractedEstimateData> {
  const fullText = [letterText, '--- ТЕКСТ ДОКУМЕНТА (ТЗ) ---', attachmentText]
    .filter(Boolean)
    .join('\n\n');

  const model = genAI.getGenerativeModel({
    model: config.gemini.model,
    systemInstruction: SYSTEM_PROMPT,
    generationConfig: {
      temperature: 0.2,
      // Gemini поддерживает режим принудительного JSON-ответа
      responseMimeType: 'application/json',
    },
  });

  const result = await model.generateContent(fullText);
  const content = result.response.text().trim();

  // Дополнительная защита: если модель всё же обернула JSON в markdown
  let jsonStr = content;
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (jsonMatch) jsonStr = jsonMatch[0];

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(jsonStr) as Record<string, unknown>;
  } catch (parseError) {
    throw new Error(
      `Gemini вернул невалидный JSON: ${(parseError as Error).message}. Фрагмент: ${jsonStr.slice(0, 200)}...`
    );
  }

  if (data.service_period_months == null || data.service_period_months === '') {
    data.service_period_months = config.defaults.SERVICE_PERIOD_MONTHS;
  }
  if (data.initial_price == null || data.initial_price === '') {
    data.initial_price = config.defaults.INITIAL_PRICE_NMCK;
  }
  if (data.procurement_link == null || data.procurement_link === '') {
    data.procurement_link = config.defaults.PROCUREMENT_LINK_NOT_FOUND;
  }

  const positions = Array.isArray(data.positions) ? data.positions : [];
  if ((data.indoor_area == null || data.indoor_area === '') && positions.length > 0) {
    const sum = positions.reduce((acc: number, p: unknown) => {
      const pos = p as { areas?: unknown[] };
      const areas = Array.isArray(pos?.areas) ? pos.areas : [];
      const areaSum = areas.reduce((a: number, b: unknown) => a + Number(b), 0);
      return acc + areaSum;
    }, 0);
    if (sum > 0) data.indoor_area = sum;
  }

  return {
    ...data,
    service_period_months: Number(data.service_period_months),
    initial_price: Number(data.initial_price),
    indoor_area: data.indoor_area != null ? Number(data.indoor_area) : null,
    territory_area: data.territory_area != null ? Number(data.territory_area) : null,
  } as ExtractedEstimateData;
}

export default { extractEstimateData };
