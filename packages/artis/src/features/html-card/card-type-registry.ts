import type { CardTypeConfig } from '../../core';

/**
 * Manages the registration, querying, and unregistration of HTML Card type configurations. The business accesses it through `artis.htmlCard.registry`.
 */
export class CardTypeRegistry {
  private readonly configs = new Map<string, CardTypeConfig>();

  /**
   * Register a single card type; keep the configuration unchanged if a card type with the same `type` already exists.
   * @param config Card type configuration
   * @returns "Check if the new configuration was successfully written."
   */
  register (config: CardTypeConfig): boolean {
    if (this.configs.has(config.type)) {
      console.warn(`[HTMLCard] CardType "${config.type}" 已注册。`);

      return false;
    }
    this.configs.set(config.type, { ...config });

    return true;
  }

  /**
   * Batch registration of card types.
   * @param configs List of Card Types Configuration
   * @returns Number of configurations successfully written
   */
  registerMany (configs: CardTypeConfig[]): number {
    return configs.reduce((count, config) => count + Number(this.register(config)), 0);
  }

  /**
   * Unregister the specified card type.
   * @param type Card type identifier
   * @returns "Check if the existing configuration has been deleted."
   */
  unregister (type: string): boolean {
    if (!this.configs.delete(type)) {
      console.warn(`[HTMLCard] CardType "${type}" 未注册。`);

      return false;
    }

    return true;
  }

  /**
   * Query the specified card type.
   * @param type Card type identifier
   * @returns Return `undefined` when not registered.
   */
  get (type: string): CardTypeConfig | undefined {
    const config = this.configs.get(type);

    return config ? { ...config } : undefined;
  }

  /** Return a read-only copy of all registered configurations. */
  getAll (): CardTypeConfig[] {
    return [...this.configs.values()].map(config => ({ ...config }));
  }

  /**
   * Check if a specified card type has been registered.
   * @param type Card type identifier
   */
  has (type: string): boolean {
    return this.configs.has(type);
  }
}
