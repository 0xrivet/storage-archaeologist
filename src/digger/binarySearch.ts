import type { Address, Hex, PublicClient } from 'viem';
import { readSlotAt } from './slotReader.js';

/**
 * find the exact block where a storage value changed
 * by binary searching between two blocks.
 *
 * given:
 *   - at `fromBlock`, the slot has value `expectedBefore`
 *   - at `toBlock`, the slot has a different value
 *
 * returns the first block where the new value appears.
 *
 * this is the core technique: instead of reading every block (could be millions),
 * binary search narrows it down in ~20 RPC calls for any range.
 *
 * example: value changed somewhere between block 18,000,000 and 18,100,000
 * → log2(100,000) ≈ 17 reads to find the exact block
 */
export async function findChangeBlock(
  client: PublicClient,
  address: Address,
  slot: Hex,
  fromBlock: bigint,
  toBlock: bigint,
  expectedBefore: Hex,
): Promise<bigint> {
  let low = fromBlock;
  let high = toBlock;

  while (high - low > 1n) {
    const mid = low + (high - low) / 2n;
    const reading = await readSlotAt(client, address, slot, mid);

    if (reading.value === expectedBefore) {
      // value hasn't changed yet at mid, search right half
      low = mid;
    } else {
      // value already changed at mid, search left half
      high = mid;
    }
  }

  return high;
}

/**
 * find all change blocks within a range by recursively binary searching.
 *
 * handles the case where multiple changes happened in the range:
 * 1. binary search to find first change
 * 2. recursively search [changeBlock, toBlock] for more changes
 *
 * stops when no more changes are found or range is exhausted.
 */
export async function findAllChangeBlocks(
  client: PublicClient,
  address: Address,
  slot: Hex,
  fromBlock: bigint,
  toBlock: bigint,
): Promise<Array<{ block: bigint; previousValue: Hex; newValue: Hex }>> {
  const changes: Array<{ block: bigint; previousValue: Hex; newValue: Hex }> = [];

  const fromReading = await readSlotAt(client, address, slot, fromBlock);
  const toReading = await readSlotAt(client, address, slot, toBlock);

  // no change in this range
  if (fromReading.value === toReading.value) {
    return changes;
  }

  // find where the first change happened
  const changeBlock = await findChangeBlock(
    client,
    address,
    slot,
    fromBlock,
    toBlock,
    fromReading.value,
  );

  const newReading = await readSlotAt(client, address, slot, changeBlock);

  changes.push({
    block: changeBlock,
    previousValue: fromReading.value,
    newValue: newReading.value,
  });

  // recursively search for more changes after this one
  if (changeBlock < toBlock) {
    const moreChanges = await findAllChangeBlocks(
      client,
      address,
      slot,
      changeBlock,
      toBlock,
    );
    changes.push(...moreChanges);
  }

  return changes;
}
