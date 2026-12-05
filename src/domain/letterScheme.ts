import type { LetterScheme } from "./models.ts";

export type PieceType = "edges" | "corners";

export interface Sticker {
  position: number;
  orientation: number;
}

/** Position order and sticker naming follow the cubing.js 3x3x3 KPuzzle definition. */
export const EDGE_POSITIONS = [
  "UF",
  "UR",
  "UB",
  "UL",
  "DF",
  "DR",
  "DB",
  "DL",
  "FR",
  "FL",
  "BR",
  "BL",
] as const;
export const CORNER_POSITIONS = [
  "UFR",
  "URB",
  "UBL",
  "ULF",
  "DRF",
  "DFL",
  "DLB",
  "DBR",
] as const;

/** Sticker names in Speffz order (A to X): the n-th letter of a scheme labels the n-th sticker. */
const SPEFFZ_ORDER: Record<PieceType, string[]> = {
  edges:
    "UB UR UF UL LU LF LD LB FU FR FD FL RU RB RD RF BU BL BD BR DF DR DB DL".split(
      " ",
    ),
  corners:
    "UBL UBR UFR UFL LUB LUF LDF LDB FUL FUR FDR FDL RUF RUB RDB RDF BUR BUL BDL BDR DFL DFR DBR DBL".split(
      " ",
    ),
};

export const SPEFFZ_SCHEME: LetterScheme = {
  edges: "ABCDEFGHIJKLMNOPQRSTUVWX",
  corners: "ABCDEFGHIJKLMNOPQRSTUVWX",
};

export function isValidLetterString(letters: string): boolean {
  return letters.length === 24 && new Set(letters.toUpperCase()).size === 24;
}

export function parseStickerName(name: string, pieceType: PieceType): Sticker {
  const positions: readonly string[] =
    pieceType === "edges" ? EDGE_POSITIONS : CORNER_POSITIONS;
  const sortLetters = (value: string) => [...value].sort().join("");
  const position = positions.findIndex(
    (candidate) => sortLetters(candidate) === sortLetters(name),
  );
  const orientation = positions[position]?.indexOf(name[0] ?? "") ?? -1;
  if (position < 0 || orientation < 0)
    throw new Error(`Unknown ${pieceType} sticker: ${name}`);
  return { position, orientation };
}

export function stickerForLetter(
  letter: string,
  pieceType: PieceType,
  scheme: LetterScheme,
): Sticker {
  const index = scheme[pieceType].toUpperCase().indexOf(letter.toUpperCase());
  const name = SPEFFZ_ORDER[pieceType][index];
  if (letter.length !== 1 || name === undefined)
    throw new Error(`Letter "${letter}" is not in the ${pieceType} scheme`);
  return parseStickerName(name, pieceType);
}

export function letterForSticker(
  sticker: Sticker,
  pieceType: PieceType,
  scheme: LetterScheme,
): string {
  const index = SPEFFZ_ORDER[pieceType].findIndex((name) => {
    const candidate = parseStickerName(name, pieceType);
    return (
      candidate.position === sticker.position &&
      candidate.orientation === sticker.orientation
    );
  });
  return scheme[pieceType][index] ?? "?";
}
