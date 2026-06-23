#!/usr/bin/env node

import { Command } from 'commander';
import { createPublicClient, http, type Address, type Hex } from 'viem';
import { mainnet } from 'viem/chains';
import { digProxyHistory } from './presets/proxyHistory.js';
import { digOwnerHistory } from './presets/ownerHistory.js';
import { digTimelockHistory } from './presets/timelockHistory.js';
import { digSafeHistory } from './presets/safeHistory.js';
import { buildTimeline } from './digger/timeline.js';

const program = new Command();

program
  .name('storage-archaeologist')
  .description('dig through smart contract storage history')
  .version('0.1.0');

function makeClient(rpc: string) {
  return createPublicClient({
    chain: mainnet,
    transport: http(rpc),
  });
}

program
  .command('proxy-history')
  .description('trace proxy implementation upgrades (EIP-1967)')
  .argument('<address>', 'contract address')
  .option('--rpc <url>', 'RPC endpoint', 'https://eth.llamarpc.com')
  .option('--from <block>', 'start block number', '0')
  .option('--to <block>', 'end block number (default: latest)')
  .action(async (address: string, opts) => {
    const client = makeClient(opts.rpc);
    const fromBlock = BigInt(opts.from);
    const toBlock = opts.to ? BigInt(opts.to) : undefined;

    console.log(`digging proxy history for ${address}...`);
    const result = await digProxyHistory(client, address as Address, fromBlock, toBlock);

    console.log(`\nfound ${result.summary.length} changes:\n`);
    for (const change of result.summary) {
      const date = change.timestamp
        ? new Date(change.timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ')
        : 'unknown';
      const flag = change.suspicious ? ' ⚠' : '';
      console.log(`  block ${change.block.toLocaleString()}  ${date}  ${change.type}: ${change.from} → ${change.to}${flag}`);
      if (change.reason) {
        console.log(`    └─ ${change.reason}`);
      }
    }
  });

program
  .command('owner-history')
  .description('trace ownership changes (OpenZeppelin Ownable)')
  .argument('<address>', 'contract address')
  .option('--rpc <url>', 'RPC endpoint', 'https://eth.llamarpc.com')
  .option('--from <block>', 'start block number', '0')
  .option('--to <block>', 'end block number (default: latest)')
  .action(async (address: string, opts) => {
    const client = makeClient(opts.rpc);
    const fromBlock = BigInt(opts.from);
    const toBlock = opts.to ? BigInt(opts.to) : undefined;

    console.log(`digging owner history for ${address}...`);
    const result = await digOwnerHistory(client, address as Address, fromBlock, toBlock);

    console.log(`\nslot used: OpenZeppelin ${result.slotUsed}`);
    console.log(`current owner: ${result.currentOwner}`);
    console.log(`ownership renounced: ${result.ownershipRenounced}\n`);

    for (const change of result.changes) {
      const date = change.timestamp
        ? new Date(change.timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ')
        : 'unknown';
      const label = change.isRenounce ? ' (renounced)' : change.isTransfer ? ' (transfer)' : '';
      console.log(`  block ${change.block.toLocaleString()}  ${date}  ${change.previousOwner} → ${change.newOwner}${label}`);
    }
  });

program
  .command('timelock-history')
  .description('trace timelock delay changes')
  .argument('<address>', 'contract address')
  .option('--rpc <url>', 'RPC endpoint', 'https://eth.llamarpc.com')
  .option('--from <block>', 'start block number', '0')
  .option('--to <block>', 'end block number (default: latest)')
  .action(async (address: string, opts) => {
    const client = makeClient(opts.rpc);
    const fromBlock = BigInt(opts.from);
    const toBlock = opts.to ? BigInt(opts.to) : undefined;

    console.log(`digging timelock history for ${address}...`);
    const result = await digTimelockHistory(client, address as Address, fromBlock, toBlock);

    console.log(`\ncurrent delay: ${result.currentDelay}`);
    console.log(`no delay (instant execution): ${result.noDelay}\n`);

    for (const change of result.changes) {
      const date = change.timestamp
        ? new Date(change.timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ')
        : 'unknown';
      const flag = change.dangerous ? ' ⚠ DANGEROUS' : '';
      console.log(`  block ${change.block.toLocaleString()}  ${date}  ${change.previousDelay} → ${change.newDelay}${flag}`);
      if (change.reason) {
        console.log(`    └─ ${change.reason}`);
      }
    }
  });

program
  .command('safe-history')
  .description('trace Safe{Wallet} configuration changes')
  .argument('<address>', 'contract address')
  .option('--rpc <url>', 'RPC endpoint', 'https://eth.llamarpc.com')
  .option('--from <block>', 'start block number', '0')
  .option('--to <block>', 'end block number (default: latest)')
  .action(async (address: string, opts) => {
    const client = makeClient(opts.rpc);
    const fromBlock = BigInt(opts.from);
    const toBlock = opts.to ? BigInt(opts.to) : undefined;

    console.log(`digging Safe history for ${address}...`);
    const result = await digSafeHistory(client, address as Address, fromBlock, toBlock);

    console.log(`\ncurrent threshold: ${result.currentThreshold}-of-${result.currentOwnerCount}`);
    console.log(`current singleton: ${result.currentSingleton}`);
    console.log(`security degraded: ${result.securityDegraded}\n`);

    for (const change of result.changes) {
      const date = change.timestamp
        ? new Date(change.timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ')
        : 'unknown';
      const flag = change.dangerous ? ' ⚠' : '';
      console.log(`  block ${change.block.toLocaleString()}  ${date}  ${change.type}: ${change.from} → ${change.to}${flag}`);
      if (change.reason) {
        console.log(`    └─ ${change.reason}`);
      }
    }
  });

program
  .command('slot-watch')
  .description('watch any arbitrary storage slot for changes')
  .argument('<address>', 'contract address')
  .argument('<slot>', 'storage slot (hex)')
  .option('--rpc <url>', 'RPC endpoint', 'https://eth.llamarpc.com')
  .option('--from <block>', 'start block number', '0')
  .option('--to <block>', 'end block number (default: latest)')
  .action(async (address: string, slot: string, opts) => {
    const client = makeClient(opts.rpc);
    const fromBlock = BigInt(opts.from);
    const toBlock = opts.to ? BigInt(opts.to) : undefined;

    console.log(`watching slot ${slot} on ${address}...`);
    const timeline = await buildTimeline(client, address as Address, slot as Hex, fromBlock, toBlock);

    console.log(`\nfirst known value: ${timeline.firstKnownValue} (block ${timeline.firstKnownBlock.toLocaleString()})`);
    console.log(`last known value:  ${timeline.lastKnownValue} (block ${timeline.lastKnownBlock.toLocaleString()})`);
    console.log(`\n${timeline.changes.length} changes found:\n`);

    for (const change of timeline.changes) {
      const date = change.timestamp
        ? new Date(change.timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ')
        : 'unknown';
      console.log(`  block ${change.changedAtBlock.toLocaleString()}  ${date}`);
      console.log(`    ${change.previousValue}`);
      console.log(`    → ${change.newValue}`);
      console.log();
    }
  });

program.parse();
