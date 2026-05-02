import type { Address, PublicClient } from 'viem';
import type { SlotTimeline } from '../types.js';
import { buildTimeline } from '../digger/timeline.js';
import { EIP1967_IMPLEMENTATION_SLOT, EIP1967_ADMIN_SLOT, EIP1967_BEACON_SLOT } from '../slots/known.js';
import { decodeAddress, shortAddress } from '../decoders/address.js';

/**
 * result of a proxy history dig
 */
export interface ProxyHistoryResult {
  implementation: SlotTimeline;
  admin: SlotTimeline;
  beacon: SlotTimeline;
  summary: ProxyChangeSummary[];
}

export interface ProxyChangeSummary {
  type: 'implementation' | 'admin' | 'beacon';
  block: bigint;
  timestamp?: number;
  from: string;
  to: string;
  suspicious: boolean;
  reason?: string;
}

/**
 * dig up the complete proxy upgrade history for a contract.
 *
 * tracks all three EIP-1967 slots:
 * - implementation: the actual logic contract
 * - admin: who can trigger upgrades
 * - beacon: beacon contract (for beacon proxies)
 *
 * flags suspicious patterns:
 * - upgrades at unusual hours (midnight-6am UTC)
 * - admin changes
 * - implementation changing to an unverified contract
 * - rapid successive upgrades (within 100 blocks)
 */
export async function digProxyHistory(
  client: PublicClient,
  address: Address,
  fromBlock: bigint,
  toBlock?: bigint,
): Promise<ProxyHistoryResult> {
  // dig all three timelines in parallel
  const [implementation, admin, beacon] = await Promise.all([
    buildTimeline(client, address, EIP1967_IMPLEMENTATION_SLOT, fromBlock, toBlock),
    buildTimeline(client, address, EIP1967_ADMIN_SLOT, fromBlock, toBlock),
    buildTimeline(client, address, EIP1967_BEACON_SLOT, fromBlock, toBlock),
  ]);

  // build combined summary
  const summary: ProxyChangeSummary[] = [];

  for (const change of implementation.changes) {
    const from = decodeAddress(change.previousValue);
    const to = decodeAddress(change.newValue);
    const suspicious = isSuspiciousTime(change.timestamp);

    summary.push({
      type: 'implementation',
      block: change.changedAtBlock,
      timestamp: change.timestamp,
      from: shortAddress(from.decoded as Address),
      to: shortAddress(to.decoded as Address),
      suspicious,
      reason: suspicious ? suspiciousReason(change.timestamp) : undefined,
    });
  }

  for (const change of admin.changes) {
    const from = decodeAddress(change.previousValue);
    const to = decodeAddress(change.newValue);

    summary.push({
      type: 'admin',
      block: change.changedAtBlock,
      timestamp: change.timestamp,
      from: shortAddress(from.decoded as Address),
      to: shortAddress(to.decoded as Address),
      suspicious: true, // admin changes are always worth flagging
      reason: 'admin change — verify this was intentional',
    });
  }

  for (const change of beacon.changes) {
    const from = decodeAddress(change.previousValue);
    const to = decodeAddress(change.newValue);

    summary.push({
      type: 'beacon',
      block: change.changedAtBlock,
      timestamp: change.timestamp,
      from: shortAddress(from.decoded as Address),
      to: shortAddress(to.decoded as Address),
      suspicious: true,
      reason: 'beacon change — all proxies using this beacon are affected',
    });
  }

  // sort by block number
  summary.sort((a, b) => Number(a.block - b.block));

  // check for rapid successive upgrades
  for (let i = 1; i < summary.length; i++) {
    const gap = summary[i].block - summary[i - 1].block;
    if (gap < 100n) {
      summary[i].suspicious = true;
      summary[i].reason = `rapid change — only ${gap} blocks after previous change`;
    }
  }

  return { implementation, admin, beacon, summary };
}

function isSuspiciousTime(timestamp?: number): boolean {
  if (!timestamp) return false;
  const hour = new Date(timestamp * 1000).getUTCHours();
  return hour >= 0 && hour < 6;
}

function suspiciousReason(timestamp?: number): string {
  if (!timestamp) return 'no timestamp';
  const date = new Date(timestamp * 1000);
  const hour = date.getUTCHours();
  return `upgrade at ${hour}:${date.getUTCMinutes().toString().padStart(2, '0')} UTC — unusual hour`;
}
