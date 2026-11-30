import { Keys } from '../core/keys';
import { ScenarioState } from '../core/ScenarioState';

/** A unique as the services know it, the same as agentic-qa-java's model.Unique. */
export interface Unique {
  uniqRegId: string;
}

/**
 * A back unique transit, the same as agentic-qa-java's BackUniqueTransit: built from a time and a comma-separated
 * list of uniques. A value that is the base name of a unique stored earlier in the scenario (Keys.BASE_UNIQUES) is
 * replaced by that unique's registration id; any other value is used as written. The scenario's data is passed in,
 * so parallel scenarios never see each other's uniques.
 *
 *   data.put(Keys.BASE_UNIQUES, new Map([['U1', { uniqRegId: 'REG-1001' }]]));
 *   new BackUniqueTransit(data, '10:00', 'U1, REG-77').uniqueRegIds;   // ['REG-1001', 'REG-77']
 */
export class BackUniqueTransit {
  private readonly regIds: string[] = [];

  /**
   * @param data      the scenario's data, for the stored uniques
   * @param time      the transit time, for example "10:00"
   * @param uniqueIds base names or registration ids, separated by commas
   */
  constructor(
    data: ScenarioState,
    readonly time: string,
    uniqueIds: string,
  ) {
    if (!uniqueIds.trim()) return; // no uniques given: add the else branch of the original class here
    const stored = data.find(Keys.BASE_UNIQUES) ?? new Map<string, Unique>();
    for (const unique of uniqueIds.split(',')) {
      const name = unique.trim(); // trimmed before the lookup, so "U1, U2" finds U2
      if (name) this.regIds.push(stored.get(name)?.uniqRegId ?? name);
    }
  }

  /** The registration ids of the transit, in the order given. */
  get uniqueRegIds(): string[] {
    return [...this.regIds];
  }
}
