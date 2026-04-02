import type { Hex } from 'viem';
import type { DecodedValue } from '../types.js';

/**
 * decode a uint256 from a 32-byte storage slot.
 *
 * the entire 32 bytes represent a single unsigned integer.
 * solidity stores uint256 as big-endian in the slot.
 */
export function decodeUint256(raw: Hex): DecodedValue {
  const value = BigInt(raw);

  return {
    raw,
    type: 'uint256',
    decoded: value,
  };
}

/**
 * decode and format with human-readable units.
 * useful for token amounts (18 decimals), timestamps, etc.
 */
export function decodeUint256WithDecimals(raw: Hex, decimals: number): DecodedValue {
  const value = BigInt(raw);
  const divisor = 10n ** BigInt(decimals);
  const whole = value / divisor;
  const fraction = value % divisor;
  const label = `${whole}.${fraction.toString().padStart(decimals, '0')}`;

  return {
    raw,
    type: 'uint256',
    decoded: value,
    label,
  };
}

/**
 * decode a uint256 as a timestamp and format as ISO date.
 */
export function decodeTimestamp(raw: Hex): DecodedValue {
  const value = BigInt(raw);
  const seconds = Number(value);

  let label: string;
  if (seconds === 0) {
    label = 'never (0)';
  } else {
    const date = new Date(seconds * 1000);
    label = date.toISOString();
  }

  return {
    raw,
    type: 'uint256',
    decoded: value,
    label,
  };
}

/**
 * decode a uint256 as a duration in seconds and format human-readable.
 * useful for timelock delays: "172800" → "2 days"
 */
export function decodeDuration(raw: Hex): DecodedValue {
  const value = BigInt(raw);
  const seconds = Number(value);

  let label: string;
  if (seconds === 0) {
    label = '0 (instant — no delay)';
  } else if (seconds < 60) {
    label = `${seconds}s`;
  } else if (seconds < 3600) {
    label = `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  } else if (seconds < 86400) {
    label = `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  } else {
    label = `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`;
  }

  return {
    raw,
    type: 'uint256',
    decoded: value,
    label,
  };
}
