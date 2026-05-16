import type { Address, PublicClient } from 'viem';
import type { SlotTimeline } from '../types.js';
import { buildTimeline } from '../digger/timeline.js';
import { OZ_OWNABLE_SLOT, OZ_OWNABLE_V5_SLOT } from '../slots/known.js';
import { decodeAddress, shortAddress, isZeroAddress } from '../decoders/address.js';

export interface OwnerHistoryResult {
  timeline: SlotTimeline;
  changes: OwnerChange[];
  currentOwner: string;
  ownershipRenounced: boolean;
  slotUsed: 'v4' | 'v5' | 'unknown';
}

export interface OwnerChange {
  block: bigint;
  timestamp?: number;
  previousOwner: string;
  newOwner: string;
  isRenounce: boolean;
  isTransfer: boolean;
}

/**
 * dig up ownership change history.
 *
 * tries both OpenZeppelin v4 (slot 0) and v5 (namespaced slot).
 * automatically detects which slot is in use by checking for non-zero values.
 *
 * tracks:
 * - ownership transfers
 * - ownership renouncements (transfer to zero address)
 * - initial owner set during deployment
 */
export async function digOwnerHistory(
  client: PublicClient,
  address: Address,
  fromBlock: bigint,
  toBlock?: bigint,
): Promise<OwnerHistoryResult> {
  // try v4 slot first (more common)
  const v4Timeline = await buildTimeline(client, address, OZ_OWNABLE_SLOT, fromBlock, toBlock);
  const v5Timeline = await buildTimeline(client, address, OZ_OWNABLE_V5_SLOT, fromBlock, toBlock);

  // determine which slot is actually the owner
  // the one with a non-zero address that looks like an owner is the right one
  const v4HasAddress = v4Timeline.lastKnownValue !== '0x0000000000000000000000000000000000000000000000000000000000000000';
  const v5HasAddress = v5Timeline.lastKnownValue !== '0x0000000000000000000000000000000000000000000000000000000000000000';

  let timeline: SlotTimeline;
  let slotUsed: 'v4' | 'v5' | 'unknown';

  if (v5HasAddress && v5Timeline.changes.length > 0) {
    timeline = v5Timeline;
    slotUsed = 'v5';
  } else if (v4HasAddress) {
    timeline = v4Timeline;
    slotUsed = 'v4';
  } else {
    // neither has data — return empty result with v4 as default
    timeline = v4Timeline;
    slotUsed = 'unknown';
  }

  const changes: OwnerChange[] = timeline.changes.map(change => {
    const prev = decodeAddress(change.previousValue);
    const next = decodeAddress(change.newValue);
    const prevAddr = prev.decoded as Address;
    const nextAddr = next.decoded as Address;

    return {
      block: change.changedAtBlock,
      timestamp: change.timestamp,
      previousOwner: shortAddress(prevAddr),
      newOwner: shortAddress(nextAddr),
      isRenounce: isZeroAddress(nextAddr),
      isTransfer: !isZeroAddress(prevAddr) && !isZeroAddress(nextAddr),
    };
  });

  const currentOwnerDecoded = decodeAddress(timeline.lastKnownValue);
  const currentOwnerAddr = currentOwnerDecoded.decoded as Address;

  return {
    timeline,
    changes,
    currentOwner: shortAddress(currentOwnerAddr),
    ownershipRenounced: isZeroAddress(currentOwnerAddr),
    slotUsed,
  };
}
