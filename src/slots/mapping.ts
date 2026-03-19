import { keccak256, encodePacked, pad, toHex, type Hex, type Address } from 'viem';

/**
 * compute the storage slot for a Solidity mapping value.
 *
 * in Solidity, `mapping(KeyType => ValueType)` at base slot `p`
 * stores the value for key `k` at:
 *   keccak256(abi.encode(k, p))
 *
 * the key is left-padded to 32 bytes and concatenated with the slot number
 * (also 32 bytes), then hashed.
 *
 * this is deterministic — if you know the mapping's base slot and the key,
 * you can compute where the value lives without the contract's ABI.
 *
 * reference: https://docs.soliditylang.org/en/latest/internals/layout_in_storage.html
 */
export function mappingSlot(key: Hex, baseSlot: bigint): Hex {
  const paddedKey = pad(key, { size: 32 });
  const paddedSlot = pad(toHex(baseSlot), { size: 32 });
  return keccak256(encodePacked(['bytes32', 'bytes32'], [paddedKey, paddedSlot]));
}

/**
 * compute the storage slot for a mapping with an address key.
 * convenience wrapper — addresses are 20 bytes, need padding to 32.
 *
 * example: mapping(address => uint256) balances at slot 1
 * → mappingSlotAddress("0x1234...", 1n) = keccak256(pad(addr) . pad(1))
 */
export function mappingSlotAddress(key: Address, baseSlot: bigint): Hex {
  return mappingSlot(key as Hex, baseSlot);
}

/**
 * compute storage slot for a nested mapping.
 *
 * for `mapping(K1 => mapping(K2 => V))` at base slot `p`:
 *   slot = keccak256(abi.encode(k2, keccak256(abi.encode(k1, p))))
 *
 * example: mapping(address => mapping(address => uint256)) allowances
 * → nestedMappingSlot(owner, spender, 2n) for ERC-20 allowances at slot 2
 */
export function nestedMappingSlot(key1: Hex, key2: Hex, baseSlot: bigint): Hex {
  const innerSlot = mappingSlot(key1, baseSlot);
  const innerSlotBigInt = BigInt(innerSlot);
  return mappingSlot(key2, innerSlotBigInt);
}

/**
 * compute storage slot for a uint256 key in a mapping.
 * useful for mappings like mapping(uint256 => ...) used in arrays-as-mappings.
 */
export function mappingSlotUint(key: bigint, baseSlot: bigint): Hex {
  return mappingSlot(pad(toHex(key), { size: 32 }), baseSlot);
}

/**
 * compute the ERC-20 balance slot for a specific holder.
 *
 * most ERC-20 tokens store balances in a mapping at slot 0 or 1.
 * OpenZeppelin ERC-20 uses slot 0 for balances.
 *
 * returns slots for both common positions — check which one has a non-zero value.
 */
export function erc20BalanceSlots(holder: Address): { slot0: Hex; slot1: Hex } {
  return {
    slot0: mappingSlotAddress(holder, 0n),
    slot1: mappingSlotAddress(holder, 1n),
  };
}

/**
 * compute the ERC-20 allowance slot.
 *
 * allowances are typically a nested mapping: mapping(owner => mapping(spender => amount))
 * usually at slot 1 or 2.
 */
export function erc20AllowanceSlots(owner: Address, spender: Address): { slot1: Hex; slot2: Hex } {
  return {
    slot1: nestedMappingSlot(owner as Hex, spender as Hex, 1n),
    slot2: nestedMappingSlot(owner as Hex, spender as Hex, 2n),
  };
}

/**
 * compute the Safe owners mapping slot.
 *
 * Safe uses a linked list for owners stored in a mapping at slot 2:
 * mapping(address => address) where each owner points to the next.
 * the sentinel value 0x1 is used as the head of the list.
 */
export function safeOwnerSlot(owner: Address): Hex {
  return mappingSlotAddress(owner, 2n);
}
