import { toHex, type Hex } from 'viem';
import type { DecodedValue, PackedField, PackedDecodeResult } from '../types.js';
import { decodeAddress } from './address.js';
import { decodeBool } from './bool.js';
import { decodeUint256 } from './uint.js';

/**
 * decode packed storage — multiple values stored in a single 32-byte slot.
 *
 * solidity packs multiple small values into one slot when they fit:
 * - bool: 1 byte
 * - uint8: 1 byte
 * - uint16: 2 bytes
 * - address: 20 bytes
 * - uint96: 12 bytes
 *
 * values are packed right-to-left (first declared variable at lowest bytes).
 *
 * example: a slot containing (bool paused, uint8 version, address admin)
 * might look like:
 *   0x000000000000000000000000d8da6bf26964af9d7ee9e44e13a0f6aab0a9ffd80301
 *                              ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^ address (20 bytes)
 *                                                                      ^^ uint8 (1 byte) = 3
 *                                                                        ^^ bool (1 byte) = true
 */
export function decodePacked(raw: Hex, fields: PackedField[]): PackedDecodeResult {
  const results: Array<{ field: PackedField; value: DecodedValue }> = [];

  // raw hex string without 0x prefix, padded to 64 chars
  const hex = raw.slice(2).padStart(64, '0');

  for (const field of fields) {
    // extract bytes from the right (LSB)
    // offset is in bytes from the right
    const startChar = 64 - (field.offset + field.size) * 2;
    const endChar = 64 - field.offset * 2;
    const fieldHex = ('0x' + hex.slice(startChar, endChar).padStart(64, '0')) as Hex;

    let decoded: DecodedValue;

    switch (field.type) {
      case 'address':
        decoded = decodeAddress(fieldHex);
        break;
      case 'bool':
        decoded = decodeBool(fieldHex);
        break;
      case 'uint256':
        decoded = decodeUint256(fieldHex);
        break;
      default:
        decoded = {
          raw: fieldHex,
          type: field.type,
          decoded: toHex(BigInt(fieldHex)),
        };
    }

    decoded.label = field.name;

    results.push({ field, value: decoded });
  }

  return {
    raw,
    fields: results,
  };
}

/**
 * extract a single field from packed storage by byte offset and size.
 * simpler than defining the full layout when you only need one value.
 */
export function extractField(raw: Hex, offset: number, size: number): Hex {
  const hex = raw.slice(2).padStart(64, '0');
  const startChar = 64 - (offset + size) * 2;
  const endChar = 64 - offset * 2;
  return ('0x' + hex.slice(startChar, endChar).padStart(64, '0')) as Hex;
}

/**
 * common packed layouts seen in production contracts.
 */
export const COMMON_PACKED_LAYOUTS = {
  // OpenZeppelin AccessControlEnumerable — slot 0 often has:
  // (address admin, bool initialized, uint8 initializationVersion)
  accessControlSlot0: [
    { name: 'initialized', offset: 0, size: 1, type: 'bool' as const },
    { name: 'version', offset: 1, size: 1, type: 'uint256' as const },
    { name: 'admin', offset: 2, size: 20, type: 'address' as const },
  ],

  // Compound-style markets often pack:
  // (uint128 supplyRate, uint128 borrowRate) in one slot
  compoundRateSlot: [
    { name: 'borrowRate', offset: 0, size: 16, type: 'uint256' as const },
    { name: 'supplyRate', offset: 16, size: 16, type: 'uint256' as const },
  ],
};
