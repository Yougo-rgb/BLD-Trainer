import type { CardCategory } from "../../domain/models.ts";
import {
  parseDelimited,
  type ImportError,
  type ParsedFile,
  type ParsedRow,
} from "./parseDelimited.ts";

export interface WordRow {
  pair: string;
  word: string;
}

export interface CommutatorRow {
  pair: string;
  commutator: string;
  category: CardCategory;
  buffer?: string;
}

export interface ParityRow {
  name: string;
  algorithm: string;
}

const COMMUTATOR_CATEGORIES: readonly CardCategory[] = [
  "edges",
  "corners",
  "parity",
  "floating-edges",
  "4bld-wings",
];

function mapRows<T>(
  content: string,
  header: string,
  mapRow: (row: ParsedRow) => T | string,
): ParsedFile<T> {
  const parsed = parseDelimited(content, header);
  const rows: (T & { line: number })[] = [];
  const errors: ImportError[] = [...parsed.errors];
  for (const row of parsed.rows) {
    const mapped = mapRow(row);
    if (typeof mapped === "string")
      errors.push({ line: row.line, message: mapped });
    else rows.push({ ...mapped, line: row.line });
  }
  return { rows, errors };
}

export function parseWordsFile(content: string): ParsedFile<WordRow> {
  return mapRows<WordRow>(content, "pair", ({ cells: [pair, word] }) =>
    pair && word ? { pair: pair.toUpperCase(), word } : "Expected: pair, word",
  );
}

export function parseCommutatorsFile(
  content: string,
): ParsedFile<CommutatorRow> {
  return mapRows<CommutatorRow>(content, "pair", ({ cells }) => {
    const [pair, commutator, rawCategory, buffer] = cells;
    if (cells.length > 4)
      return "Too many columns; quote commutators that contain commas";
    if (!pair || !commutator || !rawCategory)
      return "Expected: pair, commutator, category, buffer";
    const category = COMMUTATOR_CATEGORIES.find(
      (c) => c === rawCategory.toLowerCase(),
    );
    if (!category) return `Unknown category: ${rawCategory}`;
    return {
      pair: pair.toUpperCase(),
      commutator,
      category,
      ...(buffer ? { buffer: buffer.toUpperCase() } : {}),
    };
  });
}

export function parseParityFile(content: string): ParsedFile<ParityRow> {
  return mapRows<ParityRow>(content, "name", ({ cells }) => {
    const [name, algorithm] = cells;
    if (cells.length > 2) return "Too many columns; expected: name, algorithm";
    return name && algorithm
      ? { name, algorithm }
      : "Expected: name, algorithm";
  });
}
