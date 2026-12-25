import { generateGUID } from '../../../../shared';
import type { Command } from '../../types';
import { normalizeRulerData } from '../../../types/page';
import type { RulerSceneData } from '../../../types/page';
import type { BaseStore } from '../../../store';

/** Public parameters of `ruler.update`. */
export type RulerUpdateCommandInput = { data: Partial<RulerSceneData> };

/** Save the current ruler modification and undo or redo the changes in the original scene. */
export class RulerUpdateCommand implements Command {
  readonly id = generateGUID();
  readonly commandId = 'ruler.update';
  readonly syncSource = 'store';
  readonly isHistorical: boolean;
  private readonly before: RulerSceneData;
  private readonly after: RulerSceneData;
  private readonly target: Pick<BaseStore, 'ruler'>;

  constructor (store: BaseStore, patch: Partial<RulerSceneData>) {
    this.target = store.captureRulerTarget();
    this.before = this.target.ruler;
    this.after = normalizeRulerData({ ...this.before, ...patch });
    this.isHistorical = JSON.stringify(this.before) !== JSON.stringify(this.after);
  }
  execute (): void { this.target.ruler = this.after; }
  undo (): void { this.target.ruler = this.before; }
  redo (): void { this.execute(); }
}
