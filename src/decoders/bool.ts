import type { Hex } from 'viem';
import type { DecodedValue } from '../types.js';

/**
 * decode a boolean from a 32-byte storage slot.
 *
 * booleans occupy the lowest byte of the slot.
 * 0x00 = false, anything else = true (typically 0x01).
 *
 * in packed storage, a bool takes 1 byte and can share a slot
 * with other small values. use the packed decoder for those cases.
 */
export function decodeBool(raw: Hex): DecodedValue {
  const value = BigInt(raw);
  const decoded = value !== 0n;

  return {
    raw,
    type: 'bool',
    decoded,
    label: decoded ? 'true' : 'false',
  };
}

/**
 * check if a value is a "clean" boolean (0x00 or 0x01).
 * values like 0x02 technically decode to true but might indicate
 * the slot doesn't actually contain a boolean.
 */
export function isCleanBool(raw: Hex): boolean {
  const value = BigInt(raw);
  return value === 0n || value === 1n;
}
