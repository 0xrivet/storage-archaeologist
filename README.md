# storage-archaeologist

smart contracts don't have undo. but they do have history.

every state change on ethereum is recorded forever — ownership transfers, proxy upgrades, timelock delays, multisig threshold changes. the problem is that this history is buried in raw storage slots, not in any human-readable log.

`storage-archaeologist` digs it up. give it a contract address and a block range, and it reconstructs what changed, when, and flags anything suspicious.

## how it works

EVM storage is a key-value store: 2^256 slots, each holding 32 bytes. standards like EIP-1967 define specific slots for specific purposes (e.g., the proxy implementation address always lives at `keccak256("eip1967.proxy.implementation") - 1`).

the tool samples these slots at regular block intervals, then binary-searches the ranges where values differ to find the exact block each change happened. for a contract that upgraded 5 times over 2 years, this takes about 30 seconds and ~50 RPC calls — instead of reading millions of blocks sequentially.

## example: proxy upgrade history

```
$ npx storage-archaeologist proxy-history 0x1234... --from 18000000

Block          Date                 Implementation
─────────────────────────────────────────────────────────
18,234,567     2023-10-15 14:23     0xabc...def
19,012,345     2024-01-08 09:45     0x789...012  ← upgrade
20,456,789     2024-06-22 03:12     0x345...678  ← upgrade (3am — worth investigating)
```

that 3am upgrade? maybe a legitimate deploy from a team in a different timezone. maybe not. the tool flags it so you can check.

## install

```bash
npm install storage-archaeologist
```

or run directly:

```bash
npx storage-archaeologist <command> [options]
```

## commands

### proxy-history

trace EIP-1967 proxy implementation upgrades over time.

```bash
npx storage-archaeologist proxy-history <address> [options]
```

tracks three slots: implementation, admin, and beacon. flags suspicious patterns — upgrades at unusual hours, admin changes, rapid successive upgrades within 100 blocks.

### owner-history

trace OpenZeppelin Ownable ownership changes.

```bash
npx storage-archaeologist owner-history <address> [options]
```

automatically detects v4 (slot 0) vs v5 (namespaced slot). shows ownership transfers and renouncements.

### timelock-history

trace timelock delay changes.

```bash
npx storage-archaeologist timelock-history <address> [options]
```

the timelock delay is one of the most security-critical parameters in a protocol. reducing it to zero effectively removes the community's safety net. this command tracks every change and flags dangerous reductions.

### safe-history

trace Safe{Wallet} configuration changes.

```bash
npx storage-archaeologist safe-history <address> [options]
```

tracks threshold (N-of-M), owner count, and singleton (implementation). flags security degradation — threshold reduction, owner removal without threshold adjustment, implementation swaps.

### slot-watch

watch any arbitrary storage slot for changes.

```bash
npx storage-archaeologist slot-watch <address> <slot> [options]
```

for when you know the slot but it's not covered by a preset. use viem or cast to compute mapping slots if needed.

## common options

| option | description | default |
|--------|-------------|---------|
| `--rpc <url>` | RPC endpoint (needs archive access) | `https://eth.llamarpc.com` |
| `--from <block>` | start block number | `0` |
| `--to <block>` | end block number | latest |

## programmatic usage

```typescript
import { createPublicClient, http } from 'viem';
import { mainnet } from 'viem/chains';
import { digProxyHistory } from 'storage-archaeologist/presets/proxyHistory';
import { buildTimeline } from 'storage-archaeologist/digger/timeline';

const client = createPublicClient({
  chain: mainnet,
  transport: http('https://eth.llamarpc.com'),
});

// use a preset
const proxyHistory = await digProxyHistory(
  client,
  '0x1234...',
  18_000_000n,
);

// or dig any slot directly
const timeline = await buildTimeline(
  client,
  '0x1234...',
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc', // EIP-1967 impl slot
  18_000_000n,
);
```

## why this exists

most blockchain analysis tools focus on transactions and events. but some of the most critical state changes — proxy upgrades, admin transfers, timelock modifications — happen at the storage level. during incident response, the first question is often "when did this change, and what was it before?"

transaction logs can be incomplete. events can be missing (not all contracts emit events for admin operations). but storage changes are always there, because that's how the EVM works.

this tool is particularly useful for:

- **incident response**: "the proxy was upgraded 3 hours before the exploit — was that the attacker's setup?"
- **security audits**: "has this timelock delay ever been changed? what was the original value?"
- **protocol monitoring**: "alert me when the multisig threshold drops below 3"
- **forensics**: "reconstruct the complete ownership chain of this contract"

## requirements

- node.js >= 18
- an RPC endpoint with archive access (for historical `eth_getStorageAt`)
- [viem](https://viem.sh) (included as dependency)

## license

MIT
