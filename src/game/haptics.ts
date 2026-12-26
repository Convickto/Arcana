/**
 * Feedback tátil desativado para manter ações livres de vibração.
 */
export function triggerHaptic(
  _pattern: 'tap' | 'summon' | 'evolve' | 'attack' | 'advantage' | 'damage' | 'spell' | 'victory' | 'defeat'
): void {
  // Intentionally disabled: actions should not vibrate.
}
