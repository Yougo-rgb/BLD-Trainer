import { useState } from "react";
import type { ExportFile } from "../../application/ExportDataUseCase.ts";
import { exportData } from "../cloud.ts";
import { RestoreSection } from "./RestoreSection.tsx";
import { downloadTextFile } from "../download.ts";
import type {
  ImportKind,
  ImportReport,
} from "../../application/ImportDataUseCase.ts";
import type { RawImportBackup } from "../../domain/models.ts";
import commutatorsDemo from "../../demo/commutators.csv?raw";
import parityDemo from "../../demo/parity.csv?raw";
import wordsDemo from "../../demo/words.csv?raw";
import type { AppStore } from "../hooks/useAppStore.ts";

const IMPORTS: {
  kind: ImportKind;
  label: string;
  columns: string;
  backup: keyof RawImportBackup;
}[] = [
  {
    kind: "words",
    label: "Words File",
    columns: "pair, word",
    backup: "wordsRaw",
  },
  {
    kind: "commutators",
    label: "Commutators File",
    columns: "pair, commutator, category, buffer",
    backup: "commutatorsRaw",
  },
  {
    kind: "parity",
    label: "Parity File",
    columns: "name, algorithm",
    backup: "parityRaw",
  },
];

export function LibraryPanel({ store }: { store: AppStore }) {
  const [reports, setReports] = useState<ImportReport[]>([]);
  const [error, setError] = useState("");

  const save = ({ fileName, content }: ExportFile) =>
    downloadTextFile(fileName, content);

  const runImports = async (files: [ImportKind, string][]) => {
    setError("");
    try {
      const results: ImportReport[] = [];
      for (const [kind, content] of files)
        results.push(await store.importFile(kind, content));
      setReports(results);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };

  return (
    <section className="form scrollable">
      <h2>Library</h2>
      <p>Cards stored: {Object.keys(store.database.cards).length}</p>
      <button
        className="primary"
        onClick={() =>
          runImports([
            ["words", wordsDemo],
            ["commutators", commutatorsDemo],
            ["parity", parityDemo],
          ])
        }
      >
        Load Demo Data
      </button>
      {IMPORTS.map(({ kind, label, columns, backup }) => (
        <fieldset key={kind}>
          <legend>{label}</legend>
          <p className="hint">CSV or TSV columns: {columns}</p>
          <input
            type="file"
            accept=".csv,.tsv,.txt"
            onChange={async (event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              if (file) await runImports([[kind, await file.text()]]);
              input.value = "";
            }}
          />
          <button
            disabled={!store.backup[backup]}
            onClick={() =>
              downloadTextFile(`${kind}-backup.txt`, store.backup[backup])
            }
          >
            Download last raw import
          </button>
        </fieldset>
      ))}
      {error && <div className="warning">{error}</div>}
      {reports.map((report) => (
        <div key={report.kind} className="report">
          <strong>
            {report.kind}: {report.importedCount} rows imported,{" "}
            {report.errors.length} errors
          </strong>
          <ul>
            {report.errors.map((item, index) => (
              <li key={index}>
                Line {item.line}: {item.message}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <fieldset>
        <legend>Export</legend>
        <p className="hint">
          The JSON file holds all cards, history, solves, settings and raw
          imports.
        </p>
        <button
          className="primary"
          onClick={() =>
            save(
              exportData.fullBackup(
                store.database,
                store.settings,
                store.backup,
                Date.now(),
              ),
            )
          }
        >
          Export everything (JSON)
        </button>
        <button onClick={() => save(exportData.attemptsCsv(store.database))}>
          Attempts (CSV)
        </button>
        <button onClick={() => save(exportData.solvesCsv(store.database))}>
          Solves (CSV)
        </button>
      </fieldset>
      <RestoreSection store={store} />
      <button
        onClick={() =>
          window.confirm("Delete all cards, attempt history and solves?") &&
          store.resetData()
        }
      >
        Reset all data
      </button>
    </section>
  );
}
