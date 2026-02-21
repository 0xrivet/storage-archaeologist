import type { Address, Hex, PublicClient } from 'viem';
import type { SlotTimeline, StorageChange } from '../types.js';
import { readSlotAt, sampleSlot, findChangeRanges } from './slotReader.js';
import { findChangeBlock } from './binarySearch.js';

/**
 * default sampling interval — every 50,000 blocks (~7 days on mainnet).
 * adjust based on how granular you need and how fast your RPC is.
 */
const DEFAULT_SAMPLE_INTERVAL = 50_000n;

/**
 * build a complete timeline of storage changes for a slot.
 *
 * the approach:
 * 1. sample the slot at regular intervals to find rough change windows
 * 2. binary search within each window to find exact change blocks
 * 3. fetch timestamps for each change block
 * 4. assemble into a chronological timeline
 *
 * this is the main entry point for most use cases.
 * for a typical proxy contract that upgraded 5 times over 2 years,
 * this takes about 30 seconds and ~50 RPC calls.
 */
export async function buildTimeline(
  client: PublicClient,
  address: Address,
  slot: Hex,
  fromBlock: bigint,
  toBlock?: bigint,
  sampleInterval?: bigint,
): Promise<SlotTimeline> {
  const latestBlock = toBlock ?? await client.getBlockNumber();
  const interval = sampleInterval ?? DEFAULT_SAMPLE_INTERVAL;

  // step 1: sample at regular intervals
  const samples = await sampleSlot(
    client,
    address,
    slot,
    fromBlock,
    latestBlock,
    interval,
  );

  // step 2: find ranges where value changed
  const changeRanges = findChangeRanges(samples);

  // step 3: binary search each range
  const changes: StorageChange[] = [];

  for (const [before, after] of changeRanges) {
    const changeBlock = await findChangeBlock(
      client,
      address,
      slot,
      before.blockNumber,
      after.blockNumber,
      before.value,
    );

    // verify the new value at the change block
    const newReading = await readSlotAt(client, address, slot, changeBlock);

    // get timestamp
    const block = await client.getBlock({ blockNumber: changeBlock });

    changes.push({
      address,
      slot,
      previousValue: before.value,
      newValue: newReading.value,
      changedAtBlock: changeBlock,
      timestamp: Number(block.timestamp),
    });
  }

  // first and last known values
  const firstReading = samples[0];
  const lastReading = samples[samples.length - 1];

  return {
    address,
    slot,
    changes,
    firstKnownValue: firstReading.value,
    firstKnownBlock: firstReading.blockNumber,
    lastKnownValue: lastReading.value,
    lastKnownBlock: lastReading.blockNumber,
  };
}

/**
 * check if a slot has ever changed within a block range.
 * cheaper than building a full timeline — just reads start and end.
 */
export async function hasChanged(
  client: PublicClient,
  address: Address,
  slot: Hex,
  fromBlock: bigint,
  toBlock?: bigint,
): Promise<boolean> {
  const latestBlock = toBlock ?? await client.getBlockNumber();
  const first = await readSlotAt(client, address, slot, fromBlock);
  const last = await readSlotAt(client, address, slot, latestBlock);
  return first.value !== last.value;
}

/**
 * get the value of a slot at a specific point in time (by timestamp).
 * finds the nearest block to the given timestamp, then reads the slot.
 *
 * note: this is approximate — it estimates the block from the timestamp
 * using average block time. for exact results, use block numbers directly.
 */
export async function valueAtTime(
  client: PublicClient,
  address: Address,
  slot: Hex,
  timestamp: number,
): Promise<Hex> {
  // estimate block number from timestamp
  // mainnet: ~12 seconds per block
  const latestBlock = await client.getBlock();
  const latestTimestamp = Number(latestBlock.timestamp);
  const secondsAgo = latestTimestamp - timestamp;
  const blocksAgo = BigInt(Math.floor(secondsAgo / 12));
  const estimatedBlock = latestBlock.number - blocksAgo;

  const reading = await readSlotAt(
    client,
    address,
    slot,
    estimatedBlock > 0n ? estimatedBlock : 0n,
  );

  return reading.value;
}
