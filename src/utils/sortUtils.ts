import { DATE_COLUMNS, VIVO_DATE_COLUMNS } from './csv';
import { parseDateSortTimestamp } from './dateUtils';
import { normalizeMesInputValue, parseMesAnoSortKey } from './monthUtils';

export type SortDirection = 'asc' | 'desc';
export type SortColumnType = 'number' | 'date' | 'month' | 'text';

const NATURAL_PT_COLLATOR = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true,
});

/**
 * Checks whether a cell value represents an empty / placeholder cell that
 * should ALWAYS be placed at the bottom of sorted tables (both asc and desc).
 */
export function isBlankSortValue(val: any): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'number') return !Number.isFinite(val);
  const str = String(val).trim();
  if (!str) return true;
  const lower = str.toLowerCase();
  return (
    lower === '-' ||
    lower === '—' ||
    lower === '–' ||
    lower === 'n/a' ||
    lower === 'n/d' ||
    lower === 'nd' ||
    lower === 'null' ||
    lower === 'undefined' ||
    lower === '(em branco)'
  );
}

/**
 * Strictly parses a numeric or Brazilian/US currency value for sorting.
 * - Handles "1.234,56", "R$ 1.234,56", "-500,00", "R$ -500,00", "0,00", "1.000", "1234.56".
 * - Returns null for blanks, "—", "-", "N/A", dates, or invalid non-numeric text
 *   so they are always placed at the end in both asc and desc sorting.
 */
export function parseNumberForSort(val: any): number | null {
  if (val === null || val === undefined) return null;

  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }

  if (isBlankSortValue(val)) return null;

  let str = String(val).trim();
  let isNegative = false;

  // Accounting parentheses: "(1.234,56)"
  if (str.startsWith('(') && str.endsWith(')')) {
    isNegative = true;
    str = str.slice(1, -1).trim();
  }

  // Strip "R$" prefix and all whitespace (including non-breaking spaces)
  str = str.replace(/R\$/gi, '').replace(/[\s\u00A0]+/g, '');

  // Accounting parentheses after R$: "R$ (1.234,56)"
  if (str.startsWith('(') && str.endsWith(')')) {
    isNegative = true;
    str = str.slice(1, -1);
  }

  if (str.startsWith('-')) {
    isNegative = !isNegative;
    str = str.slice(1);
  } else if (str.startsWith('+')) {
    str = str.slice(1);
  }

  // Optional trailing percentage sign
  if (str.endsWith('%')) {
    str = str.slice(0, -1);
  }

  // Must consist strictly of digits with optional internal '.' or ',' separators
  if (!/^\d(?:[\d.,]*\d)?$/.test(str) || /[.,]{2}/.test(str)) {
    return null;
  }

  let normalized = str;

  if (str.includes('.') && str.includes(',')) {
    const lastComma = str.lastIndexOf(',');
    const lastDot = str.lastIndexOf('.');
    if (lastComma > lastDot) {
      // Brazilian format: "1.234.567,89"
      const commaCount = (str.match(/,/g) || []).length;
      if (commaCount > 1) return null;
      normalized = str.replace(/\./g, '').replace(',', '.');
    } else {
      // US/International format: "1,234,567.89"
      const dotCount = (str.match(/\./g) || []).length;
      if (dotCount > 1) return null;
      normalized = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    const commaCount = (str.match(/,/g) || []).length;
    if (commaCount === 1) {
      // Brazilian decimal: "1234,56", "0,00", "500,00"
      normalized = str.replace(',', '.');
    } else {
      // Multiple commas: US thousands separator "1,234,567"
      const parts = str.split(',');
      const validGroups = parts.slice(1).every((p) => p.length === 3);
      if (!validGroups) return null;
      normalized = str.replace(/,/g, '');
    }
  } else if (str.includes('.')) {
    const parts = str.split('.');
    if (parts.length > 2) {
      // Multiple dots: Brazilian thousands separator "1.000.000"
      const validGroups = parts.slice(1).every((p) => p.length === 3);
      if (!validGroups) return null;
      normalized = str.replace(/\./g, '');
    } else {
      const [intPart, fracPart] = parts;
      // Single dot with 3 trailing digits and non-zero 1-3 digit integer part:
      // e.g. "1.000", "25.500", "100.000" -> Brazilian thousands separator
      // Preserves decimals like "0.125" or "1234.56"
      if (fracPart.length === 3 && intPart.length >= 1 && intPart.length <= 3 && intPart !== '0') {
        normalized = `${intPart}${fracPart}`;
      }
    }
  }

  const parsed = parseFloat(normalized);
  if (!Number.isFinite(parsed)) return null;
  const result = isNegative ? -parsed : parsed;
  // Normalize -0 to 0
  return Object.is(result, -0) ? 0 : result;
}

/**
 * Parses a "Mês Input" value (e.g. "mai/2026", "01/2026") into YYYYMM for chronological sorting.
 * Returns null for blank or invalid entries so they always go to the end.
 */
export function parseMonthYearSortKey(val: any): number | null {
  if (isBlankSortValue(val)) return null;
  const normalized = normalizeMesInputValue(val);
  const key = parseMesAnoSortKey(normalized || String(val));
  if (!Number.isFinite(key) || key >= 99999990) return null;
  return key;
}

function normalizeColumnHeaderKey(columnName: string): string {
  return String(columnName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

const KNOWN_NUMERIC_COLUMNS = new Set([
  // V.TAL
  'ORCAMENTO',
  'VALOR PARCIAL R$',
  'VALOR FINAL R$',
  'VALOR FATURADO',
  'SALDO',
  'R$ PRODUCAO BI.',
  'R$ PRODUCAO BI',
  'TEMPO',
  'SEQ',
  // VIVO
  'ANO',
  'OSP ORCAMENTO',
  'OSP MEDIDO',
  'FATURADO',
  'PRODUCAO BI R$',
]);

// Columns that may contain either numeric days (e.g. "12") or text ranges (e.g. "DE 0 A 3 DIAS")
const HYBRID_NUMERIC_COLUMNS = new Set(['AGING']);

// Columns whose names are known identifiers or text (natural text sorting handles embedded numbers)
const KNOWN_TEXT_COLUMNS = new Set([
  'DC',
  'REG',
  'TIPO (CARTEIRA)',
  'TIPO (CATEIRA)',
  'TIPO DE DC',
  'DR',
  'DC SIMULACAO',
  'STATUS MED. PARCIAL',
  'STATUS MED. FINAL',
  'PEDIDO',
  'UF',
  'LOCALIDADE',
  'TIPO DE PROJETO',
  'DESCRICAO',
  'STATUS DA DC (ATUAL)',
  'PLAN. ESTRUTURANTE',
  'BACKLOG/INPUT?',
  'STATUS INFORME (CAMPO)',
  'RESP.MEDICAO',
  'PENDENCIA (IMPLANTACAO)',
  'PENDENCIA (CELULA SAP)',
  'PENDENCIA (PROJETOS)',
  'RESPONSAVEL',
  'OBS (MEDICAO)',
  // VIVO
  'REF',
  'TIPO',
  'ID',
  'DESC.',
  'STATUS DRAFT',
  'CONTRATO',
  'FAIXA STATUS',
  'STATUS MEDICAO FINAL',
  'FAIXA MEDICAO',
  'STATUS IMPL',
  'PENDENCIA',
  'RESPONSAVEL PENDENCIA',
  'RESPONSAVEL MEDICAO',
  'OBS MEDICAO',
  'ID NOVO/ANTIGO',
]);

/**
 * Automatically detects the sorting type of a column using both its name
 * and (when needed) a sample of its cell values.
 */
export function detectColumnSortType(
  columnName: string,
  sampleValues?: any[]
): SortColumnType {
  if (DATE_COLUMNS.has(columnName) || VIVO_DATE_COLUMNS.has(columnName)) {
    return 'date';
  }

  const norm = normalizeColumnHeaderKey(columnName);

  // 1. Month/Year columns (e.g., "Mês Input")
  if (norm === 'MES INPUT') {
    return 'month';
  }

  // 2. Date columns by naming pattern (covers any future date/deadline columns)
  if (
    norm.startsWith('DATA ') ||
    norm.startsWith('DT ') ||
    norm.startsWith('PRAZO ') ||
    norm.includes('PREVISAO ENTREGA')
  ) {
    return 'date';
  }

  // 3. Explicit numeric/currency columns
  if (KNOWN_NUMERIC_COLUMNS.has(norm)) {
    return 'number';
  }

  // 4. Hybrid numeric columns (e.g., AGING can be integer days OR text bands like "DE 0 A 3 DIAS")
  if (HYBRID_NUMERIC_COLUMNS.has(norm)) {
    if (sampleValues && sampleValues.length > 0) {
      let nonBlankCount = 0;
      let numericCount = 0;
      for (let i = 0; i < sampleValues.length; i++) {
        const v = sampleValues[i];
        if (isBlankSortValue(v)) continue;
        nonBlankCount++;
        if (parseNumberForSort(v) !== null) {
          numericCount++;
        }
      }
      if (nonBlankCount > 0 && numericCount === 0) {
        return 'text';
      }
    }
    return 'number';
  }

  // 5. Known text/identifier columns (sorted alphabetically with natural number ordering)
  if (KNOWN_TEXT_COLUMNS.has(norm)) {
    return 'text';
  }

  // 6. Generic numeric column-name patterns (for any future numeric columns)
  if (
    norm.includes('R$') ||
    norm.includes('VALOR') ||
    norm.includes('ORCAMENTO') ||
    norm.includes('SALDO') ||
    norm.includes('FATURADO') ||
    norm.includes('PRODUCAO BI') ||
    norm.startsWith('OSP ') ||
    norm === 'QTD' ||
    norm.includes('QUANTIDADE') ||
    norm.includes('PRECO') ||
    norm.includes('CUSTO')
  ) {
    return 'number';
  }

  // 7. Content-based fallback detection for unknown columns
  if (sampleValues && sampleValues.length > 0) {
    let inspected = 0;
    let dateHits = 0;
    let numHits = 0;

    for (let i = 0; i < sampleValues.length && inspected < 100; i++) {
      const v = sampleValues[i];
      if (isBlankSortValue(v)) continue;
      inspected++;
      if (parseDateSortTimestamp(v) !== null) {
        dateHits++;
      } else if (parseNumberForSort(v) !== null) {
        numHits++;
      }
    }

    if (inspected > 0) {
      if (dateHits / inspected >= 0.8) return 'date';
      if (numHits / inspected >= 0.8) return 'number';
    }
  }

  return 'text';
}

function extractSortKey(val: any, type: SortColumnType): number | string | null {
  switch (type) {
    case 'number':
      return parseNumberForSort(val);
    case 'date':
      return parseDateSortTimestamp(val);
    case 'month':
      return parseMonthYearSortKey(val);
    case 'text': {
      if (isBlankSortValue(val)) return null;
      return String(val).trim();
    }
  }
}

function comparePreparedKeys(
  keyA: number | string | null,
  keyB: number | string | null,
  type: SortColumnType,
  direction: SortDirection
): number {
  if (keyA === null && keyB === null) return 0;
  // Blanks / invalid values ALWAYS go to the bottom regardless of asc/desc
  if (keyA === null) return 1;
  if (keyB === null) return -1;

  if (type === 'text') {
    const cmp = NATURAL_PT_COLLATOR.compare(String(keyA), String(keyB));
    return direction === 'asc' ? cmp : -cmp;
  }

  const diff = (keyA as number) - (keyB as number);
  return direction === 'asc' ? diff : -diff;
}

/**
 * Centralized single-pair comparison function reusable across tables.
 */
export function compareColumnValues(
  aVal: any,
  bVal: any,
  type: SortColumnType,
  direction: SortDirection
): number {
  const keyA = extractSortKey(aVal, type);
  const keyB = extractSortKey(bVal, type);
  return comparePreparedKeys(keyA, keyB, type, direction);
}

/**
 * Sorts a list of records by a given column using Excel-like automatic type detection:
 * - Number/Currency: real numeric value (BR & US formats supported), blanks/invalid at end
 * - Date / Month-Year: chronological order, blanks/invalid at end
 * - Text: case-insensitive, accent-insensitive, natural number ordering ("DC 2" before "DC 10"), blanks at end
 */
export function sortRecordsByColumn<T>(
  records: T[],
  columnName: string,
  direction: SortDirection,
  getValue?: (item: T, col: string) => any
): T[] {
  if (!columnName || records.length <= 1) {
    return [...records];
  }

  const readVal = getValue
    ? (item: T) => getValue(item, columnName)
    : (item: T) => (item as any)[columnName];

  const rawValues = records.map(readVal);
  const colType = detectColumnSortType(columnName, rawValues);

  // Precompute sort keys once per row (Schwartzian transform) for optimal performance
  const decorated = records.map((item, idx) => ({
    item,
    idx,
    key: extractSortKey(rawValues[idx], colType),
  }));

  decorated.sort((a, b) => {
    const cmp = comparePreparedKeys(a.key, b.key, colType, direction);
    // Preserve original relative order for ties (stable sort)
    return cmp !== 0 ? cmp : a.idx - b.idx;
  });

  return decorated.map((entry) => entry.item);
}
