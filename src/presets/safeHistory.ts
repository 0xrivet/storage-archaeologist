import type { Address, PublicClient } from 'viem';
import type { SlotTimeline } from '../types.js';
import { buildTimeline } from '../digger/timeline.js';
import { SAFE_THRESHOLD_SLOT, SAFE_OWNER_COUNT_SLOT, SAFE_SINGLETON_SLOT } from '../slots/known.js';
import { decodeUint256 } from '../decoders/uint.js';
import { decodeAddress, shortAddress } from '../decoders/address.js';

export interface SafeHistoryResult {
  threshold: SlotTimeline;
  ownerCount: SlotTimeline;
  singleton: SlotTimeline;
  changes: SafeChange[];
  currentThreshold: bigint;
  currentOwnerCount: bigint;
  currentSingleton: string;
  securityDegraded: boolean;
}

export interface SafeChange {
  type: 'threshold' | 'ownerCount' | 'singleton';
  block: bigint;
  timestamp?: number;
  from: string;
  to: string;
  dangerous: boolean;
  reason?: string;
}

/**
 * dig up Safe{Wallet} configuration change history.
 *
 * tracks three critical parameters:
 * - threshold (N in N-of-M): how many signatures required
 * - owner count (M in N-of-M): how many signers exist
 * - singleton: the Safe implementation contract
 *
 * flags dangerous patterns:
 * - threshold reduced (fewer signatures required)
 * - threshold-to-owner ratio below 50% (e.g., 1-of-5)
 * - singleton change (implementation swap — could be a takeover)
 * - owners removed without threshold adjustment
 *
 * this is particularly relevant for incident response:
 * "the multisig had 5 owners with threshold 3 last week.
 *  now it has 2 owners with threshold 1. when did that change?"
 */
export async function digSafeHistory(
  client: PublicClient,
  address: Address,
  fromBlock: bigint,
  toBlock?: bigint,
): Promise<SafeHistoryResult> {
  const [threshold, ownerCount, singleton] = await Promise.all([
    buildTimeline(client, address, SAFE_THRESHOLD_SLOT, fromBlock, toBlock),
    buildTimeline(client, address, SAFE_OWNER_COUNT_SLOT, fromBlock, toBlock),
    buildTimeline(client, address, SAFE_SINGLETON_SLOT, fromBlock, toBlock),
  ]);

  const changes: SafeChange[] = [];

  // threshold changes
  for (const change of threshold.changes) {
    const prev = decodeUint256(change.previousValue).decoded as bigint;
    const next = decodeUint256(change.newValue).decoded as bigint;
    const reduced = next < prev;

    changes.push({
      type: 'threshold',
      block: change.changedAtBlock,
      timestamp: change.timestamp,
      from: prev.toString(),
      to: next.toString(),
      dangerous: reduced,
      reason: reduced ? `threshold reduced from ${prev} to ${next}` : undefined,
    });
  }

  // owner count changes
  for (const change of ownerCount.changes) {
    const prev = decodeUint256(change.previousValue).decoded as bigint;
    const next = decodeUint256(change.newValue).decoded as bigint;
    const removed = next < prev;

    changes.push({
      type: 'ownerCount',
      block: change.changedAtBlock,
      timestamp: change.timestamp,
      from: prev.toString(),
      to: next.toString(),
      dangerous: removed,
      reason: removed ? `owners reduced from ${prev} to ${next}` : undefined,
    });
  }

  // singleton changes — always dangerous
  for (const change of singleton.changes) {
    const prev = decodeAddress(change.previousValue);
    const next = decodeAddress(change.newValue);

    changes.push({
      type: 'singleton',
      block: change.changedAtBlock,
      timestamp: change.timestamp,
      from: shortAddress(prev.decoded as Address),
      to: shortAddress(next.decoded as Address),
      dangerous: true,
      reason: 'Safe implementation changed — verify this was a legitimate upgrade',
    });
  }

  // sort by block
  changes.sort((a, b) => Number(a.block - b.block));

  const currentThreshold = decodeUint256(threshold.lastKnownValue).decoded as bigint;
  const currentOwnerCount = decodeUint256(ownerCount.lastKnownValue).decoded as bigint;
  const currentSingletonDecoded = decodeAddress(singleton.lastKnownValue);

  // check if security has degraded
  const securityDegraded =
    currentThreshold === 1n ||
    (currentOwnerCount > 0n && currentThreshold * 2n < currentOwnerCount);

  return {
    threshold,
    ownerCount,
    singleton,
    changes,
    currentThreshold,
    currentOwnerCount,
    currentSingleton: shortAddress(currentSingletonDecoded.decoded as Address),
    securityDegraded,
  };
}
