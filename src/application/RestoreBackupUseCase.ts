import type { UserSettings } from "../domain/models.ts";
import { parseBackup } from "../domain/sync/parseBackup.ts";
import type { Snapshot } from "../domain/sync/snapshot.ts";
import type { AlgorithmValidator } from "./ImportDataUseCase.ts";

export class RestoreBackupUseCase {
  private readonly findAlgorithmError: AlgorithmValidator;

  constructor(findAlgorithmError: AlgorithmValidator) {
    this.findAlgorithmError = findAlgorithmError;
  }

  /** Backups come from files or the cloud, so structure and every algorithm are checked before use. */
  async parse(content: string, defaults: UserSettings): Promise<Snapshot> {
    const snapshot = parseBackup(content, defaults);
    for (const card of Object.values(snapshot.database.cards)) {
      if (!card.commutator) continue;
      const problem = await this.findAlgorithmError(
        card.commutator,
        card.puzzle,
      );
      if (problem)
        throw new Error(`Invalid algorithm in card ${card.pair}: ${problem}`);
    }
    return snapshot;
  }
}
