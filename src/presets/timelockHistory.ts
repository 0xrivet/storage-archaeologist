import type { Address, PublicClient } from 'viem';
import type { SlotTimeline } from '../types.js';
import { buildTimeline } from '../digger/timeline.js';
import { TIMELOCK_MIN_DELAY_SLOT } from '../slots/known.js';
import { decodeDuration } from '../decoders/uint.js';

export interface TimelockHistoryResult {
  timeline: SlotTimeline;
  changes: DelayChange[];
  currentDelay: string;
  currentDelaySeconds: bigint;
  noDelay: boolean;
}

export interface DelayChange {
  block: bigint;
  timestamp?: number;
  previousDelay: string;
  previousDelaySeconds: bigint;
  newDelay: string;
  newDelaySeconds: bigint;
  dangerous: boolean;
  reason?: string;
}

/**
 * dig up timelock delay change history.
 *
 * the timelock delay is one of the most security-critical parameters.
 * a proper timelock gives the community time to react to malicious proposals.
 * changing it to 0 effectively removes the safety net.
 *
 * this tracks every change to the minimum delay and flags dangerous patterns:
 * - delay reduced to 0 (instant execution — no safety net)
 * - delay reduced by more than 50% (significant weakening)
 * - delay reduced to under 1 hour (too short for meaningful response)
 *
 * real-world example: Drift protocol had a 0-second timelock on Solana.
 * when the admin key was compromised, the attacker could drain instantly
 * with no time for anyone to react.
 */
export async function digTimelockHistory(
  client: PublicClient,
  address: Address,
  fromBlock: bigint,
  toBlock?: bigint,
): Promise<TimelockHistoryResult> {
  const timeline = await buildTimeline(
    client,
    address,
    TIMELOCK_MIN_DELAY_SLOT,
    fromBlock,
    toBlock,
  );

  const changes: DelayChange[] = timeline.changes.map(change => {
    const prevDecoded = decodeDuration(change.previousValue);
    const newDecoded = decodeDuration(change.newValue);
    const prevSeconds = prevDecoded.decoded as bigint;
    const newSeconds = newDecoded.decoded as bigint;

    const dangerous = isDangerous(prevSeconds, newSeconds);

    return {
      block: change.changedAtBlock,
      timestamp: change.timestamp,
      previousDelay: prevDecoded.label ?? prevSeconds.toString(),
      previousDelaySeconds: prevSeconds,
      newDelay: newDecoded.label ?? newSeconds.toString(),
      newDelaySeconds: newSeconds,
      dangerous,
      reason: dangerous ? dangerousReason(prevSeconds, newSeconds) : undefined,
    };
  });

  const currentDecoded = decodeDuration(timeline.lastKnownValue);
  const currentSeconds = currentDecoded.decoded as bigint;

  return {
    timeline,
    changes,
    currentDelay: currentDecoded.label ?? currentSeconds.toString(),
    currentDelaySeconds: currentSeconds,
    noDelay: currentSeconds === 0n,
  };
}

function isDangerous(prev: bigint, next: bigint): boolean {
  // delay reduced to 0
  if (next === 0n) return true;

  // delay reduced to under 1 hour
  if (next < 3600n && prev >= 3600n) return true;

  // delay reduced by more than 50%
  if (prev > 0n && next < prev / 2n) return true;

  return false;
}

function dangerousReason(prev: bigint, next: bigint): string {
  if (next === 0n) {
    return 'delay set to 0 — proposals execute instantly with no safety net';
  }
  if (next < 3600n && prev >= 3600n) {
    return `delay reduced to under 1 hour (${next}s) — insufficient time for community response`;
  }
  if (prev > 0n && next < prev / 2n) {
    const reduction = ((prev - next) * 100n) / prev;
    return `delay reduced by ${reduction}% — significant weakening of timelock protection`;
  }
  return 'unexpected delay change';
}
