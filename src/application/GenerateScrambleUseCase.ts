import type {
  LetterScheme,
  TrainingCard,
  UserSettings,
} from "../domain/models.ts";
import {
  letterForSticker,
  stickerForLetter,
  type PieceType,
  type Sticker,
} from "../domain/letterScheme.ts";
import { relabelScrambleForOrientation } from "../domain/orientation.ts";
import {
  generateSingleCycleScramble,
  type ScrambleMode,
  type TargetPair,
} from "../domain/scrambleGenerator.ts";
import type { ScrambleSolver } from "../infrastructure/cubeSolver.ts";

export interface GeneratedScramble {
  scramble: string;
  edgeMemo: string;
  cornerMemo: string;
  edgeLetters: string;
  cornerLetters: string;
  mode: ScrambleMode;
  includeParity: boolean;
}

const SUPPORTED_BUFFERS: Record<PieceType, string> = {
  edges: "UF",
  corners: "UFR",
};

export function toTargetPair(
  card: TrainingCard,
  scheme: LetterScheme,
): TargetPair {
  if (
    card.puzzle !== "3x3x3" ||
    (card.category !== "edges" && card.category !== "corners")
  ) {
    throw new Error(
      `${card.pair}: only 3x3x3 edge and corner pairs can be targeted`,
    );
  }
  const pieceType = card.category;
  if (card.buffer && card.buffer !== SUPPORTED_BUFFERS[pieceType]) {
    throw new Error(
      `${card.pair}: only the ${SUPPORTED_BUFFERS[pieceType]} buffer is supported for ${pieceType}`,
    );
  }
  const [first, second, extra] = [...card.pair];
  if (!first || !second || extra)
    throw new Error(`${card.pair}: a targeted pair needs exactly two letters`);
  return {
    pieceType,
    label: card.pair,
    stickers: [
      stickerForLetter(first, pieceType, scheme),
      stickerForLetter(second, pieceType, scheme),
    ],
  };
}

function toLetters(
  targets: readonly Sticker[],
  pieceType: PieceType,
  scheme: LetterScheme,
): string {
  return targets
    .map((sticker) => letterForSticker(sticker, pieceType, scheme))
    .join("")
    .toUpperCase();
}

function formatMemo(letters: string): string {
  return letters.match(/.{1,2}/g)?.join(" ") ?? "";
}

export class GenerateScrambleUseCase {
  private readonly solver: ScrambleSolver;

  constructor(solver: ScrambleSolver) {
    this.solver = solver;
  }

  async execute(
    mode: ScrambleMode,
    includeParity: boolean,
    targetCards: readonly TrainingCard[],
    settings: UserSettings,
  ): Promise<GeneratedScramble> {
    const scheme = settings.letterScheme;
    const result = generateSingleCycleScramble({
      mode,
      includeParity,
      targetPairs: targetCards.map((card) => toTargetPair(card, scheme)),
    });
    const scramble = await this.solver.findScrambleForState(result.state);
    const edgeLetters = toLetters(result.edgeTargets, "edges", scheme);
    const cornerLetters = toLetters(result.cornerTargets, "corners", scheme);
    return {
      scramble: relabelScrambleForOrientation(
        scramble,
        settings.cubeOrientationRotation,
      ),
      edgeMemo: formatMemo(edgeLetters),
      cornerMemo: formatMemo(cornerLetters),
      edgeLetters,
      cornerLetters,
      mode,
      includeParity: mode === "full" && includeParity,
    };
  }
}
