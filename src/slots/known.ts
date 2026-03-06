import type { KnownSlot } from '../types.js';
import type { Hex } from 'viem';

/**
 * well-known storage slot constants.
 *
 * these are deterministic — computed from EIP specifications or standard
 * contract patterns. if a contract follows the standard, these slots
 * will contain the expected values regardless of the contract's source code.
 */

// EIP-1967: Standard Proxy Storage Slots
// https://eips.ethereum.org/EIPS/eip-1967
//
// these slots are chosen to avoid collisions with contract storage.
// they're computed as: keccak256("eip1967.proxy.<name>") - 1
export const EIP1967_IMPLEMENTATION_SLOT: Hex =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
export const EIP1967_ADMIN_SLOT: Hex =
  '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';
export const EIP1967_BEACON_SLOT: Hex =
  '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';

// OpenZeppelin Ownable
// owner is typically at slot 0 for Ownable, but can vary.
// OZ v5 stores owner at a namespaced slot.
export const OZ_OWNABLE_SLOT: Hex =
  '0x0000000000000000000000000000000000000000000000000000000000000000';
// OZ v5 namespaced: keccak256("openzeppelin.storage.Ownable") - 1
export const OZ_OWNABLE_V5_SLOT: Hex =
  '0x9016d09d72d40fdae2fd8ceac6b6234c7706214fd39c1cd1e609a0528c199300';

// Gnosis Safe / Safe{Wallet}
// slot 0: singleton (implementation)
// slot 3: owner count
// slot 4: threshold
export const SAFE_SINGLETON_SLOT: Hex =
  '0x0000000000000000000000000000000000000000000000000000000000000000';
export const SAFE_OWNER_COUNT_SLOT: Hex =
  '0x0000000000000000000000000000000000000000000000000000000000000003';
export const SAFE_THRESHOLD_SLOT: Hex =
  '0x0000000000000000000000000000000000000000000000000000000000000004';

// TimelockController (OpenZeppelin)
// the minimum delay is stored at a specific slot depending on version
export const TIMELOCK_MIN_DELAY_SLOT: Hex =
  '0x0000000000000000000000000000000000000000000000000000000000000002';

// AccessControl default admin
// slot depends heavily on the contract — this is the common OZ layout
export const ACCESS_CONTROL_ADMIN_SLOT: Hex =
  '0x0000000000000000000000000000000000000000000000000000000000000000';

/**
 * all known slot definitions with metadata
 */
export const KNOWN_SLOTS: KnownSlot[] = [
  {
    slot: EIP1967_IMPLEMENTATION_SLOT,
    name: 'EIP-1967 Implementation',
    type: 'address',
    description: 'proxy implementation address (upgradeable proxy pattern)',
    standard: 'EIP-1967',
  },
  {
    slot: EIP1967_ADMIN_SLOT,
    name: 'EIP-1967 Admin',
    type: 'address',
    description: 'proxy admin address (who can upgrade)',
    standard: 'EIP-1967',
  },
  {
    slot: EIP1967_BEACON_SLOT,
    name: 'EIP-1967 Beacon',
    type: 'address',
    description: 'beacon contract address (beacon proxy pattern)',
    standard: 'EIP-1967',
  },
  {
    slot: OZ_OWNABLE_SLOT,
    name: 'Ownable Owner (slot 0)',
    type: 'address',
    description: 'contract owner — check if this is actually the owner slot for your contract',
  },
  {
    slot: OZ_OWNABLE_V5_SLOT,
    name: 'OZ v5 Ownable Owner',
    type: 'address',
    description: 'OpenZeppelin v5 namespaced Ownable owner slot',
    standard: 'OZ-v5',
  },
  {
    slot: SAFE_SINGLETON_SLOT,
    name: 'Safe Singleton',
    type: 'address',
    description: 'Safe{Wallet} implementation address',
    standard: 'Safe',
  },
  {
    slot: SAFE_OWNER_COUNT_SLOT,
    name: 'Safe Owner Count',
    type: 'uint256',
    description: 'number of Safe owners',
    standard: 'Safe',
  },
  {
    slot: SAFE_THRESHOLD_SLOT,
    name: 'Safe Threshold',
    type: 'uint256',
    description: 'required number of confirmations for Safe transactions',
    standard: 'Safe',
  },
  {
    slot: TIMELOCK_MIN_DELAY_SLOT,
    name: 'Timelock Min Delay',
    type: 'uint256',
    description: 'minimum delay in seconds for timelock operations',
    standard: 'TimelockController',
  },
];

/**
 * look up a known slot by its hex value
 */
export function identifySlot(slot: Hex): KnownSlot | undefined {
  return KNOWN_SLOTS.find(k => k.slot.toLowerCase() === slot.toLowerCase());
}

/**
 * get all known slots for a specific standard
 */
export function slotsForStandard(standard: string): KnownSlot[] {
  return KNOWN_SLOTS.filter(k => k.standard === standard);
}
