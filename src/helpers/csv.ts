import _startCase from 'lodash/startCase';
import * as Papa from 'papaparse';

export interface CsvColumn {
  field: string;
  header: string;
  dataType: string;
}

/** @deprecated Use parseCsvFile instead */
export const csvFileToJson = async (file: File): Promise<any[]> => {
  const text = await file.text();
  const results = await new Promise((resolve, reject) => {
    Papa.parse(text, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (header: string): string => {
        if (header.trim().toLowerCase() === 'id') return 'id';
        return header.trim();
      },
      transform: (value: string, field: string | number): string => {
        // Ensure field is treated as string if it's a number (column index)
        if (typeof field === 'number') field = String(field);
        if (field === 'id') {
          return value.trim();
        }
        return value;
      },
      complete: (res) => resolve(res),
      error: (err: any) => reject(err),
    });
  });
  return (results as { data: any[] }).data;
};

/**
 * Derive the next CSV filename from a base filename and options
 * @param filename The base filename
 * @param options.suffix The suffix to add to the filename
 * @param options.timestamp The date to add to the filename
 * @returns The next CSV filename
 */
export function deriveNextCsvFilename(
  filename: string,
  options: {
    suffix?: string;
    timestamp?: Date;
  } = {},
): string {
  // Strip metadata and extension
  let next = filename.replace(/(__.+)?\.csv$/i, '');

  // Add metadata
  const metadata: string[] = [];
  if (options.suffix) metadata.push(options.suffix);
  if (options.timestamp) metadata.push(formatTimestamp(options.timestamp));
  if (metadata.length) next += `__${metadata.join('-')}`;

  // Add extension
  next += '.csv';

  return next;
}

/**
 * Sanitize a raw string into a safe CSV filename base (without extension):
 * trims, collapses any run of characters outside Unicode letters, combining marks,
 * ASCII digits, and `_` `-` into a single dash, and strips leading/trailing dashes.
 * Combining marks stay attached, so accents and vowel signs are not turned into dashes.
 * @param name The raw filename base
 * @returns The sanitized filename base
 */
export function sanitizeCsvFilename(name: string): string {
  return name
    .trim()
    .replace(/[^\p{L}\p{M}0-9_-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Trigger a browser download of a CSV string.
 * @param csv The CSV string to download
 * @param filename The filename to use for the downloaded file
 */
export const downloadCsv = (csv: string, filename: string) => {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const csvUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', csvUrl);
  link.setAttribute('download', filename);
  // NB: Required by Firefox to actually trigger the download
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(csvUrl);
};

/**
 * Format a date for CSV filenames
 * @param now The date to format
 * @returns A YYYYMMDD-HHMM string
 */
export function formatTimestamp(now: Date): string {
  const day = now.getDate().toString().padStart(2, '0');
  const month = (now.getMonth() + 1).toString().padStart(2, '0');
  const year = now.getFullYear();
  const hours = now.getHours().toString().padStart(2, '0');
  const minutes = now.getMinutes().toString().padStart(2, '0');

  return `${year}${month}${day}-${hours}${minutes}`;
}

/**
 * Generate CSV columns from a JSON object.
 * @param rawJson The JSON object to generate columns from.
 * @returns An array of CsvColumn objects.
 */
export function generateColumns(rawJson: Record<string, unknown>): CsvColumn[] {
  const columns: CsvColumn[] = [];
  Object.keys(rawJson).forEach((colKey) => {
    // Hide orgIds column
    if (colKey === 'orgIds') return;

    let dataType: string = typeof rawJson[colKey];
    if (dataType === 'object') {
      if (rawJson[colKey] instanceof Date) dataType = 'date';
    }
    columns.push({
      field: colKey,
      header: _startCase(colKey),
      dataType,
    });
  });
  return columns;
}

/**
 * Parse a CSV file to an array of objects where each non-empty CSV row becomes
 * an object w/ properties per CSV column
 * @param file The CSV file to parse
 * @param options.normalizedHeaders Optional map of lowercase-to-normalized headers
 * @param options.omitColumns Optional array of column names to omit from the results
 * @returns The parsed data, or null if the file could not be read or the CSV is malformed
 */
export const parseCsvFile = async (
  file: File,
  options: {
    normalizedHeaders?: Record<string, string>;
    omitColumns?: string[];
  } = {},
): Promise<Record<string, string>[] | null> => {
  let text: string;
  try {
    text = await file.text();
  } catch {
    return null;
  }

  let results: Papa.ParseResult<Record<string, string>>;
  try {
    results = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (header: string): string => {
        return options.normalizedHeaders?.[header.trim().toLowerCase()] ?? header.trim();
      },
      transform: (v: string): string => v.trim(),
    });
  } catch {
    return null;
  }

  // Delete omitted columns from the results
  if (options.omitColumns?.length) {
    const omit = new Set(options.omitColumns);
    for (const row of results.data) {
      for (const key of omit) delete row[key];
    }
  }

  return results.errors.length === 0 ? results.data : null;
};

/**
 * Unparse an array of objects into a CSV string
 * @param data The data to unparse
 * @param keys Optional array of keys to determine CSV header order
 * @returns A CSV string representing the data
 */
export const unparseCsvFile = (data: Record<string, unknown>[], keys?: string[]): string => {
  const [firstRow] = data;
  if (!firstRow) {
    return !keys ? '' : Papa.unparse({ data: [], fields: keys }, { newline: '\n' });
  }

  let fields = Object.keys(firstRow);
  if (keys) {
    fields = [...keys, ...fields.filter((v) => !keys.includes(v))];
  }

  return Papa.unparse(
    {
      data,
      fields,
    },
    {
      newline: '\n',
    },
  );
};
