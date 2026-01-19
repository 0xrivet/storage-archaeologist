import type { Address, Hex, PublicClient } from 'viem';

/**
 * a single storage reading at a specific block
 */
export interface StorageReading {
  address: Address;
  slot: Hex;
  value: Hex;
  blockNumber: bigint;
}

/**
 * a detected change in storage value between two blocks
 */
export interface StorageChange {
  address: Address;
  slot: Hex;
  previousValue: Hex;
  newValue: Hex;
  changedAtBlock: bigint;
  timestamp?: number;
}

/**
 * complete timeline of changes for a single slot
 */
export interface SlotTimeline {
  address: Address;
  slot: Hex;
  changes: StorageChange[];
  firstKnownValue: Hex;
  firstKnownBlock: bigint;
  lastKnownValue: Hex;
  lastKnownBlock: bigint;
}

/**
 * decoded value from a storage slot
 */
export interface DecodedValue {
  raw: Hex;
  type: SlotType;
  decoded: string | bigint | boolean | Address;
  label?: string;
}

/**
 * known slot types for decoding
 */
export type SlotType = 'address' | 'uint256' | 'bool' | 'bytes32' | 'packed';

/**
 * a known storage slot with metadata
 */
export interface KnownSlot {
  slot: Hex;
  name: string;
  type: SlotType;
  description: string;
  standard?: string;
}

/**
 * packed storage layout — multiple values in one 32-byte slot
 */
export interface PackedField {
  name: string;
  offset: number; // byte offset from right (LSB)
  size: number; // size in bytes
  type: SlotType;
}

/**
 * result of a packed storage decode
 */
export interface PackedDecodeResult {
  raw: Hex;
  fields: Array<{
    field: PackedField;
    value: DecodedValue;
  }>;
}

/**
 * preset configuration for tracking specific contract patterns
 */
export interface PresetConfig {
  name: string;
  description: string;
  slots: KnownSlot[];
}

/**
 * options for the digger
 */
export interface DigOptions {
  client: PublicClient;
  address: Address;
  fromBlock: bigint;
  toBlock?: bigint;
  resolution?: bigint; // block interval for initial sampling
}

/**
 * batch query request
 */
export interface BatchQuery {
  address: Address;
  slot: Hex;
  blockNumber: bigint;
}

/**
 * batch query result
 */
export interface BatchResult {
  query: BatchQuery;
  value: Hex;
  error?: string;
}

/**
 * output format options
 */
export type OutputFormat = 'table' | 'json';

/**
 * CLI options
 */
export interface CLIOptions {
  rpc: string;
  address: Address;
  fromBlock: string;
  toBlock?: string;
  output?: OutputFormat;
  slot?: Hex;
}
