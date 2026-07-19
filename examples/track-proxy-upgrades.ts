/**
 * example: track proxy implementation upgrades over time.
 *
 * this shows how to use storage-archaeologist to reconstruct the
 * complete upgrade history of an EIP-1967 proxy contract.
 *
 * usage:
 *   npx tsx examples/track-proxy-upgrades.ts <proxy-address> [--from <block>]
 *
 * what it does:
 * 1. reads the EIP-1967 implementation slot at regular historical intervals
 * 2. binary searches to find exact blocks where upgrades happened
 * 3. fetches block timestamps for each upgrade
 * 4. flags suspicious patterns (unusual hours, rapid changes)
 */

import { createPublicClient, http, type Address } from 'viem';
import { mainnet } from 'viem/chains';
import { digProxyHistory } from '../src/presets/proxyHistory.js';

// --- configuration ---

const RPC_URL = process.env.RPC_URL ?? 'https://eth.llamarpc.com';

// default: start from the merge (block 15537393, sept 2022)
const DEFAULT_FROM_BLOCK = 15_537_393n;

// --- parse args ---

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('usage: npx tsx examples/track-proxy-upgrades.ts <proxy-address> [--from <block>]');
  process.exit(1);
}

const address = args[0] as Address;
let fromBlock = DEFAULT_FROM_BLOCK;

const fromIdx = args.indexOf('--from');
if (fromIdx !== -1 && args[fromIdx + 1]) {
  fromBlock = BigInt(args[fromIdx + 1]);
}

// --- run ---

async function main() {
  const client = createPublicClient({
    chain: mainnet,
    transport: http(RPC_URL),
  });

  console.log(`\ntracking proxy upgrades for ${address}`);
  console.log(`scanning from block ${fromBlock.toLocaleString()} to latest...\n`);

  const startTime = Date.now();
  const result = await digProxyHistory(client, address, fromBlock);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  // display implementation changes
  const implChanges = result.summary.filter((c) => c.type === 'implementation');

  if (implChanges.length === 0) {
    console.log('no implementation changes found in this range.');
    console.log('the contract may not be an EIP-1967 proxy, or it was never upgraded.\n');
    return;
  }

  console.log('Block          Date                 Implementation');
  console.log('─'.repeat(60));

  for (const change of implChanges) {
    const blockStr = change.block.toLocaleString().padEnd(14);
    const date = change.timestamp
      ? new Date(change.timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ')
      : 'unknown         ';

    let note = '';
    if (change.suspicious && change.reason) {
      note = ` ← ${change.reason}`;
    } else if (implChanges.indexOf(change) > 0) {
      note = ' ← upgrade';
    }

    console.log(`${blockStr} ${date.padEnd(20)} ${change.to}${note}`);
  }

  // admin changes
  const adminChanges = result.summary.filter((c) => c.type === 'admin');
  if (adminChanges.length > 0) {
    console.log(`\nadmin changes (${adminChanges.length}):`);
    for (const change of adminChanges) {
      const date = change.timestamp
        ? new Date(change.timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ')
        : 'unknown';
      console.log(`  block ${change.block.toLocaleString()}  ${date}  ${change.from} → ${change.to}`);
    }
  }

  console.log(`\ncompleted in ${elapsed}s`);

  // summary
  const suspicious = result.summary.filter((c) => c.suspicious);
  if (suspicious.length > 0) {
    console.log(`\n⚠ ${suspicious.length} suspicious change(s) flagged — review recommended`);
  }
}

main().catch((err) => {
  console.error('error:', err.message ?? err);
  process.exit(1);
});
