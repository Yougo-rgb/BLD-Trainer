import type {
  CardDatabase,
  RawImportBackup,
  UserSettings,
} from "../domain/models.ts";

export interface ExportFile {
  fileName: string;
  content: string;
}

/** Quotes every cell and defuses leading characters that spreadsheets would evaluate as formulas. */
function toCsv(rows: (string | number | boolean)[][]): string {
  const cell = (value: string | number | boolean) => {
    const text = String(value);
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return rows.map((row) => row.map(cell).join(",")).join("\n");
}

export class ExportDataUseCase {
  serializeBackup(
    database: CardDatabase,
    settings: UserSettings,
    rawImports: RawImportBackup,
    now: number,
  ): string {
    const payload = {
      format: "bld-trainer-export",
      version: 2,
      exportedAt: new Date(now).toISOString(),
      database,
      settings,
      rawImports,
    };
    return JSON.stringify(payload);
  }

  fullBackup(
    database: CardDatabase,
    settings: UserSettings,
    rawImports: RawImportBackup,
    now: number,
  ): ExportFile {
    return {
      fileName: "bld-trainer-backup.json",
      content: this.serializeBackup(database, settings, rawImports, now),
    };
  }

  attemptsCsv(database: CardDatabase): ExportFile {
    const rows = Object.values(database.cards).flatMap((card) =>
      card.attempts.map((a) => [
        card.pair,
        card.category,
        a.mode,
        a.source ?? "drill",
        new Date(a.timestamp).toISOString(),
        a.durationMs,
        a.isSuccess,
      ]),
    );
    const header = [
      "pair",
      "category",
      "mode",
      "source",
      "date",
      "duration_ms",
      "success",
    ];
    return {
      fileName: "bld-trainer-attempts.csv",
      content: toCsv([header, ...rows]),
    };
  }

  solvesCsv(database: CardDatabase): ExportFile {
    const rows = database.solves.map((s) => [
      new Date(s.timestamp).toISOString(),
      s.scrambleMode,
      s.includeParity,
      s.scramble,
      s.isSuccess,
      s.totalMs,
      s.memoMs ?? "",
      s.executionMs ?? "",
      s.commutatorSplits
        .map((c) => `${c.kind}:${c.label}:${c.durationMs}`)
        .join(" "),
    ]);
    const header = [
      "date",
      "mode",
      "parity",
      "scramble",
      "success",
      "total_ms",
      "memo_ms",
      "execution_ms",
      "splits",
    ];
    return {
      fileName: "bld-trainer-solves.csv",
      content: toCsv([header, ...rows]),
    };
  }
}
