import { isValidLetterString } from "../letterScheme.ts";
import type { CardDatabase, UserSettings } from "../models.ts";
import { CUBE_ORIENTATIONS } from "../orientation.ts";
import type { Snapshot } from "./snapshot.ts";

type Json = Record<string, unknown>;

const CATEGORIES = [
  "edges",
  "corners",
  "parity",
  "floating-edges",
  "4bld-wings",
];
const PUZZLES = ["3x3x3", "4x4x4", "5x5x5"];
const MODES = ["word", "commutator", "parity"];
const RESERVED_KEYS = ["__proto__", "constructor", "prototype"];

function fail(what: string): never {
  throw new Error(`Not a valid BLD Trainer backup: ${what}`);
}

const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const isFlag = (value: unknown): value is boolean => typeof value === "boolean";
const isOptional = (value: unknown, check: (v: unknown) => boolean) =>
  value === undefined || check(value);

function expect(condition: boolean, what: string): void {
  if (!condition) fail(what);
}

function entries(value: unknown, what: string): [string, unknown][] {
  if (!isObject(value)) fail(what);
  const result = Object.entries(value);
  expect(
    result.every(([key]) => !RESERVED_KEYS.includes(key)),
    `reserved key in ${what}`,
  );
  return result;
}

function checkAttempt(value: unknown): void {
  expect(
    isObject(value) &&
      isCount(value["timestamp"]) &&
      isCount(value["durationMs"]) &&
      MODES.includes(value["mode"] as string) &&
      isFlag(value["isSuccess"]) &&
      isOptional(value["source"], (s) => s === "drill" || s === "solve") &&
      isOptional(value["solveId"], isText),
    "damaged attempt",
  );
}

function checkCard(id: string, value: unknown): void {
  if (!isObject(value)) fail(`card ${id}`);
  const scheduling = value["scheduling"];
  expect(
    value["id"] === id &&
      PUZZLES.includes(value["puzzle"] as string) &&
      CATEGORIES.includes(value["category"] as string) &&
      isText(value["pair"]) &&
      ["word", "commutator", "buffer"].every((key) =>
        isOptional(value[key], isText),
      ) &&
      isOptional(value["isMustPractice"], isFlag) &&
      isObject(scheduling) &&
      [
        "easeFactor",
        "intervalDays",
        "nextReviewTimestamp",
        "averageTimeMs",
      ].every((key) => isCount(scheduling[key])) &&
      Array.isArray(value["attempts"]),
    `card ${id}`,
  );
  (value["attempts"] as unknown[]).forEach(checkAttempt);
}

function checkSolve(value: unknown): void {
  expect(
    isObject(value) &&
      isText(value["id"]) &&
      isText(value["scramble"]) &&
      isCount(value["timestamp"]) &&
      isCount(value["totalMs"]) &&
      isFlag(value["isSuccess"]) &&
      isFlag(value["includeParity"]) &&
      ["full", "edges", "corners"].includes(value["scrambleMode"] as string) &&
      ["none", "memo-execution", "full"].includes(
        value["splitMode"] as string,
      ) &&
      isOptional(value["memoMs"], isCount) &&
      isOptional(value["executionMs"], isCount) &&
      Array.isArray(value["commutatorSplits"]) &&
      value["commutatorSplits"].every(
        (s) =>
          isObject(s) &&
          ["edges", "corners", "parity"].includes(s["kind"] as string) &&
          isText(s["label"]) &&
          isCount(s["durationMs"]),
      ),
    "damaged solve",
  );
}

function parseDatabase(value: unknown): CardDatabase {
  if (!isObject(value) || value["schemaVersion"] !== 1)
    fail("unsupported database version");
  entries(value["cards"], "cards").forEach(([id, card]) => checkCard(id, card));
  expect(
    entries(value["wordsByPair"], "words").every(([, word]) => isText(word)),
    "words",
  );
  const mustPracticeWords = value["mustPracticeWords"] ?? {};
  expect(
    entries(mustPracticeWords, "word markers").every(([, flag]) =>
      isFlag(flag),
    ),
    "word markers",
  );
  const solves = value["solves"] ?? [];
  if (!Array.isArray(solves)) fail("solves");
  solves.forEach(checkSolve);
  return {
    ...(value as unknown as CardDatabase),
    mustPracticeWords: mustPracticeWords as Record<string, boolean>,
    solves,
  };
}

/** Unknown or invalid settings fall back to the given defaults instead of rejecting the whole file. */
function parseSettings(value: unknown, defaults: UserSettings): UserSettings {
  const stored = isObject(value) ? value : {};
  const pick = <K extends keyof UserSettings>(
    key: K,
    isValid: (v: unknown) => boolean,
  ): UserSettings[K] =>
    isValid(stored[key]) ? (stored[key] as UserSettings[K]) : defaults[key];
  const isPositiveInteger = (v: unknown) =>
    Number.isInteger(v) && (v as number) >= 1;
  return {
    theme: pick("theme", (v) => v === "light" || v === "dark"),
    cubeOrientationRotation: pick("cubeOrientationRotation", (v) =>
      CUBE_ORIENTATIONS.includes(v as string),
    ),
    targetDateTimestamp: pick("targetDateTimestamp", isCount),
    dailyTimeBudgetMinutes: pick(
      "dailyTimeBudgetMinutes",
      (v) => isCount(v) && v >= 1,
    ),
    show3DCube: pick("show3DCube", isFlag),
    slowestCardCount: pick("slowestCardCount", isPositiveInteger),
    rankingSize: pick("rankingSize", isPositiveInteger),
    splitMode: pick(
      "splitMode",
      (v) => v === "none" || v === "memo-execution" || v === "full",
    ),
    executionOrder: pick(
      "executionOrder",
      (v) => v === "edges-first" || v === "corners-first",
    ),
    targetTimeMs: pick(
      "targetTimeMs",
      (v) =>
        isObject(v) &&
        MODES.every((m) => isCount(v[m]) && (v[m] as number) > 0),
    ),
    letterScheme: pick(
      "letterScheme",
      (v) =>
        isObject(v) &&
        [v["edges"], v["corners"]].every(
          (s) => isText(s) && isValidLetterString(s),
        ),
    ),
    syncReminderThreshold: pick(
      "syncReminderThreshold",
      (v) => v === null || isPositiveInteger(v),
    ),
  };
}

export function parseBackup(content: string, defaults: UserSettings): Snapshot {
  let payload: unknown;
  try {
    payload = JSON.parse(content);
  } catch {
    fail("the file is not JSON");
  }
  if (!isObject(payload) || payload["format"] !== "bld-trainer-export")
    fail("unknown format");
  if (payload["version"] !== 2) fail("unsupported version");
  const raw = isObject(payload["rawImports"]) ? payload["rawImports"] : {};
  const text = (key: string) => (isText(raw[key]) ? raw[key] : "");
  return {
    database: parseDatabase(payload["database"]),
    settings: parseSettings(payload["settings"], defaults),
    rawImports: {
      wordsRaw: text("wordsRaw"),
      commutatorsRaw: text("commutatorsRaw"),
      parityRaw: text("parityRaw"),
    },
  };
}
