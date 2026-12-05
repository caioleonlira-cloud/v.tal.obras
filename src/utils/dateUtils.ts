/**
 * Date utilities for Brazilian date format (DD/MM/YYYY)
 * Provides automatic input masking, validation, and conversion for HTML5 date pickers.
 */

/**
 * Automatically masks an input string into DD/MM/YYYY format while the user types.
 * Allows digits only and inserts slashes at the correct positions.
 */
export function maskDateInput(val: any): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  // Keep only digits, maximum 8 digits (DDMMYYYY)
  const digits = str.replace(/\D/g, '').slice(0, 8);
  
  if (digits.length <= 2) {
    return digits;
  }
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Validates whether a given string is a valid DD/MM/YYYY date or empty.
 * Returns true if empty (cleared) or a genuine calendar date.
 */
export function isValidDateBR(val: any): boolean {
  if (val === null || val === undefined) return true;
  const str = String(val).trim();
  if (!str || str === '—' || str === '-') return true;
  const match = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return false;

  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);

  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;

  // Days per month considering leap years
  const daysInMonth = new Date(year, month, 0).getDate();
  return day >= 1 && day <= daysInMonth;
}

/**
 * Converts a DD/MM/YYYY string to HTML5 input[type=date] format YYYY-MM-DD
 */
export function dateBRToISO(val: any): string {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  if (!str) return '';
  // If already in ISO format YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const match = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/**
 * Converts an HTML5 input[type=date] format YYYY-MM-DD to DD/MM/YYYY
 */
export function dateISOToBR(val: any): string {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  if (!str) return '';
  // If already in DD/MM/YYYY format
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    return str;
  }
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Parses a date value (dd/mm/aaaa, d/m/aaaa, dd/mm/aa, aaaa-mm-dd, Date, or Firestore Timestamp)
 * into a UTC timestamp (milliseconds) for accurate chronological sorting.
 * Returns null for empty, dash ("—", "-"), "N/A", or invalid/unparseable dates.
 */
export function parseDateSortTimestamp(val: any): number | null {
  if (val === null || val === undefined) return null;

  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val.getTime();
  }

  // Firestore Timestamp-like object
  if (typeof val === 'object' && typeof val.toDate === 'function') {
    const d = val.toDate();
    return d instanceof Date && !isNaN(d.getTime()) ? d.getTime() : null;
  }

  const str = String(val).trim();
  if (!str || str === '-' || str === '—' || str === '–' || /^n\/?a$/i.test(str)) {
    return null;
  }

  const buildValidUTC = (
    year: number,
    month: number,
    day: number,
    hour = 0,
    minute = 0,
    second = 0
  ): number | null => {
    if (year < 1900 || year > 2100) return null;
    if (month < 1 || month > 12) return null;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (day < 1 || day > daysInMonth) return null;
    return Date.UTC(year, month - 1, day, hour, minute, second);
  };

  // Brazilian format: d/m/yyyy, dd/mm/yyyy, dd/mm/yy (with optional HH:mm or HH:mm:ss)
  const brMatch = str.match(
    /^(\d{1,2})[/.](\d{1,2})[/.](\d{2}|\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (brMatch) {
    const day = parseInt(brMatch[1], 10);
    const month = parseInt(brMatch[2], 10);
    let year = parseInt(brMatch[3], 10);
    if (brMatch[3].length === 2) {
      year = year >= 70 ? 1900 + year : 2000 + year;
    }
    const hour = brMatch[4] ? parseInt(brMatch[4], 10) : 0;
    const minute = brMatch[5] ? parseInt(brMatch[5], 10) : 0;
    const second = brMatch[6] ? parseInt(brMatch[6], 10) : 0;
    return buildValidUTC(year, month, day, hour, minute, second);
  }

  // ISO format: yyyy-mm-dd (with optional time)
  const isoMatch = str.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    const hour = isoMatch[4] ? parseInt(isoMatch[4], 10) : 0;
    const minute = isoMatch[5] ? parseInt(isoMatch[5], 10) : 0;
    const second = isoMatch[6] ? parseInt(isoMatch[6], 10) : 0;
    return buildValidUTC(year, month, day, hour, minute, second);
  }

  return null;
}

/**
 * Compares two date values chronologically.
 * Empty / "—" / invalid date cells ALWAYS stay at the end in both 'asc' and 'desc' orders.
 */
export function compareDateValues(aVal: any, bVal: any, direction: 'asc' | 'desc'): number {
  const tsA = parseDateSortTimestamp(aVal);
  const tsB = parseDateSortTimestamp(bVal);

  if (tsA === null && tsB === null) return 0;
  if (tsA === null) return 1;
  if (tsB === null) return -1;

  return direction === 'asc' ? tsA - tsB : tsB - tsA;
}
