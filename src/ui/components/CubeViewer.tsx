import { useEffect, useRef } from "react";
import { TwistyPlayer } from "cubing/twisty";
import type { PuzzleType } from "../../domain/models.ts";
import { invertAlgorithm } from "../../infrastructure/algorithms.ts";

interface CubeViewerProps {
  puzzle: PuzzleType;
  algorithm: string;
  orientationRotation: string;
  showSolution: boolean;
}

export function CubeViewer({
  puzzle,
  algorithm,
  orientationRotation,
  showSolution,
}: CubeViewerProps) {
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<TwistyPlayer | null>(null);

  useEffect(() => {
    const instance = new TwistyPlayer({
      background: "none",
      hintFacelets: "none",
      controlPanel: "none",
    });
    player.current = instance;
    container.current?.appendChild(instance);
    return () => instance.remove();
  }, []);

  useEffect(() => {
    const instance = player.current;
    if (!instance) return;
    instance.puzzle = puzzle;
    instance.experimentalSetupAlg =
      `${orientationRotation} ${invertAlgorithm(algorithm)}`.trim();
    instance.alg = showSolution ? algorithm : "";
    instance.controlPanel = showSolution ? "bottom-row" : "none";
    instance.timestamp = "start";
  }, [puzzle, algorithm, orientationRotation, showSolution]);

  return <div className="cube-viewer" ref={container} />;
}
