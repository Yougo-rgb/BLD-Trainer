import Papa from "papaparse";

export interface ImportError {
  line: number;
  message: string;
}

export interface ParsedRow {
  line: number;
  cells: string[];
}

export interface ParsedFile<T> {
  rows: (T & { line: number })[];
  errors: ImportError[];
}

export function parseDelimited(
  content: string,
  headerFirstCell: string,
): { rows: ParsedRow[]; errors: ImportError[] } {
  const result = Papa.parse<string[]>(content.replace(/^\uFEFF/, ""), {
    delimiter: content.includes("\t") ? "\t" : "",
    skipEmptyLines: false,
  });
  const rows = result.data
    .map((cells, index) => ({
      line: index + 1,
      cells: cells.map((cell) => cell.trim()),
    }))
    .filter((row) => row.cells.some(Boolean));
  if (rows[0]?.cells[0]?.toLowerCase() === headerFirstCell) rows.shift();

  const errors = result.errors
    .filter((error) => error.code !== "UndetectableDelimiter")
    .map((error) => ({ line: (error.row ?? 0) + 1, message: error.message }));
  return { rows, errors };
}
