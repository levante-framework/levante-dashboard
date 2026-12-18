import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deriveNextCsvFilename,
  downloadCsv,
  formatTimestamp,
  generateColumns,
  parseCsvFile,
  sanitizeCsvFilename,
  unparseCsvFile,
} from './csv';

const makeFile = (content: string[][]) =>
  new File([content.map((row) => row.join(',')).join('\n')], 'test.csv', { type: 'text/csv' });

describe('deriveNextCsvFilename', () => {
  const suffix = 'registered';
  const timestamp = new Date(2024, 10, 28, 14, 35);
  const timestampStr = '20241128-1435';

  it('adds .csv extension when filename does not have it', () => {
    expect(deriveNextCsvFilename('foo')).toBe('foo.csv');
    expect(deriveNextCsvFilename('foo.txt')).toBe('foo.txt.csv');
  });

  it('replaces .csv extension case-insensitively', () => {
    expect(deriveNextCsvFilename('foo.Csv')).toBe('foo.csv');
    expect(deriveNextCsvFilename('foo.CSV', { suffix })).toBe(`foo__${suffix}.csv`);
    expect(deriveNextCsvFilename('foo.cSV', { suffix, timestamp })).toBe(`foo__${suffix}-${timestampStr}.csv`);
  });

  it('returns the filename with no metadata when no options are given', () => {
    expect(deriveNextCsvFilename('foo.csv')).toBe('foo.csv');
  });

  it('adds metadata when options are provided', () => {
    expect(deriveNextCsvFilename('foo.csv', { suffix })).toBe(`foo__${suffix}.csv`);
    expect(deriveNextCsvFilename('foo.csv', { timestamp })).toBe(`foo__${timestampStr}.csv`);
    expect(deriveNextCsvFilename('foo.csv', { suffix, timestamp })).toBe(`foo__${suffix}-${timestampStr}.csv`);
  });

  it('strips previous metadata', () => {
    expect(deriveNextCsvFilename(`foo__${suffix}.csv`)).toBe('foo.csv');
    expect(deriveNextCsvFilename(`foo__${timestampStr}.csv`)).toBe('foo.csv');
    expect(deriveNextCsvFilename(`foo__${suffix}-${timestampStr}.csv`)).toBe('foo.csv');
  });

  it('replaces old metadata with new metadata', () => {
    expect(deriveNextCsvFilename(`foo__errors-20260508-1407.csv`, { suffix })).toBe(`foo__${suffix}.csv`);
    expect(deriveNextCsvFilename(`foo__errors-20260508-1407.csv`, { timestamp })).toBe(`foo__${timestampStr}.csv`);
    expect(deriveNextCsvFilename(`foo__errors-20260508-1407.csv`, { suffix, timestamp })).toBe(
      `foo__${suffix}-${timestampStr}.csv`,
    );
  });

  it('only strips metadata and extension', () => {
    expect(deriveNextCsvFilename('foo_bar_baz__registered-20260508-1407.csv')).toBe('foo_bar_baz.csv');
  });
});

describe('sanitizeCsvFilename', () => {
  it('leaves an already-safe name unchanged and preserves case', () => {
    expect(sanitizeCsvFilename('My_Org-users')).toBe('My_Org-users');
  });

  it('trims surrounding whitespace', () => {
    expect(sanitizeCsvFilename('  My Org  ')).toBe('My-Org');
  });

  it('replaces spaces and disallowed characters with a dash', () => {
    expect(sanitizeCsvFilename('My Org: Users/2024')).toBe('My-Org-Users-2024');
  });

  it('collapses runs of disallowed characters into a single dash', () => {
    expect(sanitizeCsvFilename('a   b')).toBe('a-b');
    expect(sanitizeCsvFilename('a & % b')).toBe('a-b');
  });

  it('strips leading and trailing dashes', () => {
    expect(sanitizeCsvFilename('***edge***')).toBe('edge');
    expect(sanitizeCsvFilename('-already-dashed-')).toBe('already-dashed');
  });

  it('keeps letters, digits, dashes, and underscores', () => {
    expect(sanitizeCsvFilename('Group_1-A2')).toBe('Group_1-A2');
  });

  it('keeps letters from other scripts and still replaces symbols with a dash', () => {
    expect(sanitizeCsvFilename('progress-report-בית-ספר')).toBe('progress-report-בית-ספר');
    expect(sanitizeCsvFilename('progress-report-مدرسة')).toBe('progress-report-مدرسة');
    expect(sanitizeCsvFilename('בית: ספר')).toBe('בית-ספר');
  });

  it('keeps combining marks attached instead of turning them into dashes', () => {
    expect(sanitizeCsvFilename('ש\u05B8לו\u05B9ם')).toBe('ש\u05B8לו\u05B9ם');
    expect(sanitizeCsvFilename('م\u064Eدرسة')).toBe('م\u064Eدرسة');
    expect(sanitizeCsvFilename('na\u0303me')).toBe('na\u0303me');
    expect(sanitizeCsvFilename('ש\u05B8לו\u05B9ם: בית')).toBe('ש\u05B8לו\u05B9ם-בית');
  });

  it('returns an empty string when nothing survives sanitization', () => {
    expect(sanitizeCsvFilename('   ')).toBe('');
    expect(sanitizeCsvFilename('@#$%')).toBe('');
  });
});

describe('downloadCsv', () => {
  let createObjectURL: ReturnType<typeof vi.fn>;
  let revokeObjectURL: ReturnType<typeof vi.fn>;
  let appendChild: ReturnType<typeof vi.fn>;
  let removeChild: ReturnType<typeof vi.fn>;
  let click: ReturnType<typeof vi.fn>;
  let originalCreateElement: typeof document.createElement;
  let originalAppendChild: typeof document.body.appendChild;
  let originalRemoveChild: typeof document.body.removeChild;

  beforeEach(() => {
    createObjectURL = vi.fn(() => 'mock-blob-url');
    revokeObjectURL = vi.fn();
    appendChild = vi.fn();
    removeChild = vi.fn();
    click = vi.fn();

    global.URL.createObjectURL = createObjectURL;
    global.URL.revokeObjectURL = revokeObjectURL;

    originalCreateElement = document.createElement.bind(document);
    document.createElement = vi.fn((tag: string) => {
      const el = originalCreateElement(tag);
      if (tag === 'a') el.click = click;
      return el;
    });

    originalAppendChild = document.body.appendChild.bind(document.body);
    originalRemoveChild = document.body.removeChild.bind(document.body);
    document.body.appendChild = appendChild;
    document.body.removeChild = removeChild;
  });

  afterEach(() => {
    document.createElement = originalCreateElement;
    document.body.appendChild = originalAppendChild;
    document.body.removeChild = originalRemoveChild;
  });

  it('creates a CSV Blob with the correct MIME type', () => {
    downloadCsv('a,b\n1,2', 'test.csv');

    expect(createObjectURL).toHaveBeenCalledOnce();
    const [blob] = createObjectURL.mock.calls[0] as unknown as [Blob];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('text/csv;charset=utf-8;');
  });

  it('triggers a download via an anchor element with the given filename', () => {
    downloadCsv('a,b\n1,2', 'my-file.csv');

    expect(appendChild).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect(removeChild).toHaveBeenCalledOnce();

    const link = appendChild.mock.calls[0]?.[0] as HTMLAnchorElement;
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('mock-blob-url');
    expect(link.getAttribute('download')).toBe('my-file.csv');
  });

  it('revokes the object URL after triggering the download', () => {
    downloadCsv('a,b\n1,2', 'test.csv');

    expect(revokeObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith('mock-blob-url');
  });

  it('writes the provided CSV string to the Blob', async () => {
    downloadCsv('id,name\n1,Alice', 'test.csv');

    const [blob] = createObjectURL.mock.calls[0] as unknown as [Blob];
    expect(await blob.text()).toBe('id,name\n1,Alice');
  });
});

describe('formatTimestamp', () => {
  it('formats a date as YYYYMMDD-HHMM', () => {
    expect(formatTimestamp(new Date(2024, 10, 28, 14, 35))).toBe('20241128-1435');
  });

  it('pads a single-digit month with a leading zero', () => {
    expect(formatTimestamp(new Date(2024, 0, 28, 14, 35))).toBe('20240128-1435');
  });

  it('pads a single-digit day with a leading zero', () => {
    expect(formatTimestamp(new Date(2024, 10, 5, 14, 35))).toBe('20241105-1435');
  });

  it('pads single-digit hours with a leading zero', () => {
    expect(formatTimestamp(new Date(2024, 10, 28, 9, 35))).toBe('20241128-0935');
  });

  it('pads single-digit minutes with a leading zero', () => {
    expect(formatTimestamp(new Date(2024, 10, 28, 14, 7))).toBe('20241128-1407');
  });
});

describe('generateColumns', () => {
  it('returns an empty array for an empty object', () => {
    expect(generateColumns({})).toEqual([]);
  });

  it('generates a column with field, startCase header, and correct dataType', () => {
    const result = generateColumns({ firstName: 'Alice', age: 30, isActive: true });
    expect(result).toEqual([
      { field: 'firstName', header: 'First Name', dataType: 'string' },
      { field: 'age', header: 'Age', dataType: 'number' },
      { field: 'isActive', header: 'Is Active', dataType: 'boolean' },
    ]);
  });

  it('uses dataType "date" for Date values', () => {
    const result = generateColumns({ createdAt: new Date() });
    expect(result[0]).toMatchObject({ field: 'createdAt', dataType: 'date' });
  });

  it('uses dataType "object" for plain objects', () => {
    const result = generateColumns({ meta: { foo: 'bar' } });
    expect(result[0]).toMatchObject({ field: 'meta', dataType: 'object' });
  });

  it('omits the orgIds column', () => {
    const result = generateColumns({ orgIds: ['org1'], name: 'Alice' });
    expect(result).toHaveLength(1);
    expect(result[0]?.field).toBe('name');
  });
});

describe('parseCsvFile', () => {
  it('parses a basic CSV into an array of objects', async () => {
    const csv = makeFile([['name,age'], ['Alice,30'], ['Bob,25']]);
    const result = await parseCsvFile(csv);
    expect(result).toEqual([
      { name: 'Alice', age: '30' },
      { name: 'Bob', age: '25' },
    ]);
  });

  it('returns an empty array for a header-only CSV', async () => {
    const csv = makeFile([['name,age']]);
    const result = await parseCsvFile(csv);
    expect(result).toEqual([]);
  });

  describe('header handling', () => {
    it('trims non-normalized header names', async () => {
      for (const header of ['NAME', ' Name ', ' name ']) {
        const csv = makeFile([[`${header},age`], ['Alice,30']]);
        const result = await parseCsvFile(csv);
        expect(result).toEqual([{ [header.trim()]: 'Alice', age: '30' }]);
      }
    });

    it('handles empty header names by producing an empty string value', async () => {
      const csv = makeFile([['', 'age'], ['foo,30']]);
      const result = await parseCsvFile(csv);
      expect(result).toEqual([{ '': 'foo', age: '30' }]);
    });

    it('handles duplicate header names w/ suffix', async () => {
      const csv = makeFile([['name,name,name'], ['foo,bar,baz']]);
      const result = await parseCsvFile(csv);
      expect(result).toEqual([{ name: 'foo', name_1: 'bar', name_2: 'baz' }]);
    });
  });

  describe('value handling', () => {
    it('trims whitespace from values', async () => {
      const csv = makeFile([['id,name'], ['  abc123  , Alice ']]);
      const result = await parseCsvFile(csv);
      expect(result).toEqual([{ id: 'abc123', name: 'Alice' }]);
    });

    it('skips empty and blank lines', async () => {
      const csv = makeFile([['name,age'], ['Alice,30'], [''], ['   '], [','], ['Bob,25']]);
      const result = await parseCsvFile(csv);
      expect(result).toEqual([
        { name: 'Alice', age: '30' },
        { name: 'Bob', age: '25' },
      ]);
    });

    it('handles quoted fields containing commas', async () => {
      const csv = makeFile([['name,address'], ['Alice,"123 Main St, Suite 4"'], ['Bob,"456 Elm St, Apt 2"']]);
      const result = await parseCsvFile(csv);
      expect(result).toEqual([
        { name: 'Alice', address: '123 Main St, Suite 4' },
        { name: 'Bob', address: '456 Elm St, Apt 2' },
      ]);
    });
  });

  describe('error handling', () => {
    it('rejects when the CSV has parse errors (e.g. unterminated quote)', async () => {
      const csv = makeFile([['name,age'], ['"Alice,30'], ['Bob,25'], ['Charlie,35']]);
      const result = await parseCsvFile(csv);
      expect(result).toBeNull();
    });

    it('rejects when the CSV has rows w/ too many columns', async () => {
      const csv = makeFile([['name,value'], ['foo,'], ['bar,bar'], ['baz,baz,baz']]);
      const result = await parseCsvFile(csv);
      expect(result).toBeNull();
    });

    it('rejects when the CSV has rows w/ too few columns', async () => {
      const csv = makeFile([['name,value'], ['foo'], ['bar,bar']]);
      const result = await parseCsvFile(csv);
      expect(result).toBeNull();
    });

    it('returns null when file.text() rejects', async () => {
      // Browsers reject file.text() on cancelled streams or permission errors.
      // parseCsvFile must surface this as the same null contract used for
      // malformed CSVs, so callers don't see an unhandled rejection.
      const file = {
        text: () => Promise.reject(new Error('read failed')),
      } as unknown as File;
      const result = await parseCsvFile(file);
      expect(result).toBeNull();
    });
  });

  describe('options.normalizedHeaders', () => {
    it('maps lowercased headers to normalized names', async () => {
      const csv = makeFile([['ID,FirstName'], ['abc123,Alice']]);
      const result = await parseCsvFile(csv, {
        normalizedHeaders: { id: 'id', firstname: 'firstName' },
      });
      expect(result).toEqual([{ id: 'abc123', firstName: 'Alice' }]);
    });

    it('falls back to the trimmed header when no mapping matches', async () => {
      const csv = makeFile([[' Unknown , name'], ['x,Alice']]);
      const result = await parseCsvFile(csv, {
        normalizedHeaders: { id: 'id' },
      });
      expect(result).toEqual([{ Unknown: 'x', name: 'Alice' }]);
    });
  });

  describe('options.omitColumns', () => {
    it('removes a single named column from every row', async () => {
      const csv = makeFile([['name,age,errors'], ['Alice,30,bad email'], ['Bob,25,']]);
      const result = await parseCsvFile(csv, { omitColumns: ['errors'] });
      expect(result).toEqual([
        { name: 'Alice', age: '30' },
        { name: 'Bob', age: '25' },
      ]);
    });

    it('removes multiple named columns', async () => {
      const csv = makeFile([['name,age,errors,notes'], ['Alice,30,bad email,hi']]);
      const result = await parseCsvFile(csv, { omitColumns: ['errors', 'notes'] });
      expect(result).toEqual([{ name: 'Alice', age: '30' }]);
    });

    it('is a no-op when the named column does not exist', async () => {
      const csv = makeFile([['name,age'], ['Alice,30']]);
      const result = await parseCsvFile(csv, { omitColumns: ['errors'] });
      expect(result).toEqual([{ name: 'Alice', age: '30' }]);
    });

    it('does not mutate keys that are not listed', async () => {
      const csv = makeFile([['name,errors,age'], ['Alice,bad,30']]);
      const result = await parseCsvFile(csv, { omitColumns: ['errors'] });
      expect(result).toHaveLength(1);
      expect(Object.keys(result?.[0] ?? {})).toEqual(['name', 'age']);
    });

    it('applies after normalizedHeaders, so omit keys must use the normalized name', async () => {
      const csv = makeFile([['Errors,name'], ['bad,Alice']]);
      const result = await parseCsvFile(csv, {
        normalizedHeaders: { errors: 'errors' },
        omitColumns: ['errors'],
      });
      expect(result).toEqual([{ name: 'Alice' }]);
    });

    it('treats an empty omitColumns array as a no-op', async () => {
      const csv = makeFile([['name,age'], ['Alice,30']]);
      const result = await parseCsvFile(csv, { omitColumns: [] });
      expect(result).toEqual([{ name: 'Alice', age: '30' }]);
    });

    it('returns null when the CSV has parse errors, even with omitColumns set', async () => {
      const csv = makeFile([['name,errors'], ['"Alice,bad']]);
      const result = await parseCsvFile(csv, { omitColumns: ['errors'] });
      expect(result).toBeNull();
    });
  });
});

describe('unparseCsvFile', () => {
  it('unparses an array of objects into a CSV string', () => {
    const data = [
      { name: 'Alice', age: '30' },
      { name: 'Bob', age: '25' },
    ];
    const result = unparseCsvFile(data);
    expect(result).toEqual('name,age\nAlice,30\nBob,25');
  });

  it('returns an empty string for empty data when no keys are provided', () => {
    expect(unparseCsvFile([])).toEqual('');
  });

  it('serializes non-string values (numbers, booleans, null, arrays) using Papa defaults', () => {
    const data = [
      {
        name: 'Alice',
        age: 30,
        isActive: true,
        nickname: null,
        singleTag: ['org1'],
        emptyTags: [],
        tags: ['org1', 'org2', 'org3'],
      },
    ];
    const result = unparseCsvFile(data);
    expect(result).toEqual(
      'name,age,isActive,nickname,singleTag,emptyTags,tags\nAlice,30,true,,org1,,"org1,org2,org3"',
    );
  });

  describe('keys parameter', () => {
    it('orders columns according to the provided keys', () => {
      const data = [
        { name: 'Alice', age: '30' },
        { name: 'Bob', age: '25' },
      ];
      const result = unparseCsvFile(data, ['age', 'name']);
      expect(result).toEqual('age,name\n30,Alice\n25,Bob');
    });

    it('appends extraneous keys (not in keys) to the end in their original order', () => {
      const data = [{ name: 'Alice', age: '30', email: 'a@example.com' }];
      const result = unparseCsvFile(data, ['email']);
      expect(result).toEqual('email,name,age\na@example.com,Alice,30');
    });

    it('includes provided keys not present in the data with empty values', () => {
      const data = [{ name: 'Alice', age: '30' }];
      const result = unparseCsvFile(data, ['name', 'age', 'email']);
      expect(result).toEqual('name,age,email\nAlice,30,');
    });

    it('uses the data row key order when an empty keys array is provided', () => {
      const data = [{ name: 'Alice', age: '30' }];
      const result = unparseCsvFile(data, []);
      expect(result).toEqual('name,age\nAlice,30');
    });

    it('returns a header row (no data rows) when data is empty but keys are provided', () => {
      expect(unparseCsvFile([], ['name', 'age'])).toEqual('name,age\n');
    });

    it('quotes empty-data headers that contain commas or quotes', () => {
      expect(unparseCsvFile([], ['na,me', 'a"ge'])).toEqual('"na,me","a""ge"\n');
    });
  });
});
