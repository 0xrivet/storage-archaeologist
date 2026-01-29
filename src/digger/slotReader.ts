import type { Address, Hex, PublicClient } from 'viem';
import type { StorageReading } from '../types.js';

/**
 * read a storage slot at a specific historical block.
 *
 * this is the fundamental operation — eth_getStorageAt with a block number.
 * most archive nodes support this going back to genesis, but some providers
 * only keep recent state. if your node doesn't support historical queries,
 * you'll get an error or zero value.
 */
export async function readSlotAt(
  client: PublicClient,
  address: Address,
  slot: Hex,
  blockNumber: bigint,
): Promise<StorageReading> {
  const value = await client.getStorageAt({
    address,
    slot,
    blockNumber,
  });

  return {
    address,
    slot,
    value: (value ?? '0x0000000000000000000000000000000000000000000000000000000000000000') as Hex,
    blockNumber,
  };
}

/**
 * read a storage slot at the latest block
 */
export async function readSlotLatest(
  client: PublicClient,
  address: Address,
  slot: Hex,
): Promise<StorageReading> {
  const blockNumber = await client.getBlockNumber();
  return readSlotAt(client, address, slot, blockNumber);
}

/**
 * sample a slot at regular intervals between two blocks.
 * returns readings at each sample point. use this to get a rough
 * picture before running binary search on the interesting ranges.
 *
 * example: sample every 10,000 blocks from 18M to 20M
 * → 200 readings, takes ~10 seconds with batching
 * → you can see where the value changes, then binary search those ranges
 */
export async function sampleSlot(
  client: PublicClient,
  address: Address,
  slot: Hex,
  fromBlock: bigint,
  toBlock: bigint,
  interval: bigint,
): Promise<StorageReading[]> {
  const readings: StorageReading[] = [];
  let current = fromBlock;

  while (current <= toBlock) {
    const reading = await readSlotAt(client, address, slot, current);
    readings.push(reading);
    current += interval;
  }

  // always include the last block if we haven't already
  if (current - interval < toBlock) {
    const last = await readSlotAt(client, address, slot, toBlock);
    readings.push(last);
  }

  return readings;
}

/**
 * find ranges where the value changed between consecutive samples.
 * returns pairs of [beforeBlock, afterBlock] where the value differs.
 */
export function findChangeRanges(
  readings: StorageReading[],
): Array<[StorageReading, StorageReading]> {
  const ranges: Array<[StorageReading, StorageReading]> = [];

  for (let i = 1; i < readings.length; i++) {
    if (readings[i].value !== readings[i - 1].value) {
      ranges.push([readings[i - 1], readings[i]]);
    }
  }

  return ranges;
}
