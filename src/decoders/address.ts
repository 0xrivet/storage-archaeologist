import { getAddress, type Address, type Hex } from 'viem';
import type { DecodedValue } from '../types.js';

/**
 * decode an address from a 32-byte storage slot.
 *
 * addresses are stored right-aligned (lower 20 bytes) in the 32-byte slot.
 * the upper 12 bytes should be zero for a clean address value.
 *
 * example:
 *   slot value: 0x000000000000000000000000d8da6bf26964af9d7ee9e44e13a0f6aab0a9ffd8
 *   decoded:     0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 (vitalik.eth)
 */
export function decodeAddress(raw: Hex): DecodedValue {
  // extract lower 20 bytes
  const addressHex = ('0x' + raw.slice(-40)) as Address;

  let checksummed: Address;
  try {
    checksummed = getAddress(addressHex);
  } catch {
    checksummed = addressHex;
  }

  return {
    raw,
    type: 'address',
    decoded: checksummed,
  };
}

/**
 * check if a storage slot value looks like it contains an address.
 * addresses have 12 zero bytes in the upper portion.
 */
export function looksLikeAddress(raw: Hex): boolean {
  // strip 0x prefix, check upper 24 hex chars are zero
  const upper = raw.slice(2, 26);
  return upper === '000000000000000000000000';
}

/**
 * check if an address is the zero address
 */
export function isZeroAddress(address: Address): boolean {
  return address.toLowerCase() === '0x0000000000000000000000000000000000000000';
}

/**
 * format an address for display — abbreviated form
 */
export function shortAddress(address: Address): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
