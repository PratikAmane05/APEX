// Dependency-free (no pixi) so the store can use it.
import type { AgentCharacterName } from './cast';

/** Anchor characters in picker order (the Legend's mascot excluded). */
export const ANCHOR_KEYS: AgentCharacterName[] = [
  'jim', 'pam', 'dwight', 'kevin', 'angela', 'oscar', 'stanley',
  'phyllis', 'andy', 'kelly', 'ryan', 'toby', 'creed', 'meredith',
];

/** A stable character for an agent nobody picked one for, from its id, so a
 *  fleet of hive-spawned Anchors isn't all one colour. */
export function characterForId(id: string): AgentCharacterName {
  const h = [...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return ANCHOR_KEYS[h % ANCHOR_KEYS.length];
}
