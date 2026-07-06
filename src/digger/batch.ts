import type { PublicClient } from 'viem';
import type { BatchQuery, BatchResult } from '../types.js';
import { readSlotAt } from './slotReader.js';

/**
 * default rate limit: max concurrent requests to avoid overwhelming the RPC.
 * most public endpoints allow 10-25 req/s. paid endpoints handle more.
 * adjust based on your provider — alchemy handles 330/s on growth plan,
 * while a free infura endpoint might throttle at 10/s.
 */
const DEFAULT_CONCURRENCY = 10;

/**
 * delay between batches in milliseconds.
 * gives the RPC time to breathe between bursts.
 */
const DEFAULT_BATCH_DELAY_MS = 100;

/**
 * batch multiple eth_getStorageAt calls with rate limiting.
 *
 * when building timelines, we often need hundreds of storage reads.
 * sending them all at once will get you rate-limited or banned.
 * this batches them into manageable chunks with delays between.
 *
 * example: 200 reads at concurrency 10 = 20 batches
 * with 100ms delay = ~2 seconds total + RPC latency
 */
export async function batchQuery(
  client: PublicClient,
  queries: BatchQuery[],
  options?: {
    concurrency?: number;
    batchDelayMs?: number;
    onProgress?: (completed: number, total: number) => void;
  },
): Promise<BatchResult[]> {
  const concurrency = options?.concurrency ?? DEFAULT_CONCURRENCY;
  const delayMs = options?.batchDelayMs ?? DEFAULT_BATCH_DELAY_MS;
  const results: BatchResult[] = [];
  let completed = 0;

  // split into chunks
  const chunks = chunkArray(queries, concurrency);

  for (const chunk of chunks) {
    const chunkResults = await Promise.allSettled(
      chunk.map(async (query) => {
        const reading = await readSlotAt(
          client,
          query.address,
          query.slot,
          query.blockNumber,
        );
        return {
          query,
          value: reading.value,
        } as BatchResult;
      }),
    );

    for (let i = 0; i < chunkResults.length; i++) {
      const result = chunkResults[i];
      if (result.status === 'fulfilled') {
        results.push(result.value);
      } else {
        results.push({
          query: chunk[i],
          value: '0x0' as `0x${string}`,
          error: result.reason instanceof Error
            ? result.reason.message
            : String(result.reason),
        });
      }
      completed++;
    }

    if (options?.onProgress) {
      options.onProgress(completed, queries.length);
    }

    // delay between batches (skip after the last one)
    if (chunks.indexOf(chunk) < chunks.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  return results;
}

/**
 * batch query with automatic retry on failures.
 *
 * RPCs are flaky. a batch of 200 reads might have 3-5 random failures.
 * this retries failed queries up to `maxRetries` times with exponential backoff.
 */
export async function batchQueryWithRetry(
  client: PublicClient,
  queries: BatchQuery[],
  options?: {
    concurrency?: number;
    batchDelayMs?: number;
    maxRetries?: number;
    onProgress?: (completed: number, total: number) => void;
  },
): Promise<BatchResult[]> {
  const maxRetries = options?.maxRetries ?? 3;
  let results = await batchQuery(client, queries, options);

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const failed = results.filter((r) => r.error);
    if (failed.length === 0) break;

    // exponential backoff before retry
    await sleep(Math.min(1000 * Math.pow(2, attempt), 10000));

    const retryQueries = failed.map((r) => r.query);
    const retryResults = await batchQuery(client, retryQueries, {
      ...options,
      // slow down on retries
      concurrency: Math.max(1, Math.floor((options?.concurrency ?? DEFAULT_CONCURRENCY) / 2)),
      batchDelayMs: (options?.batchDelayMs ?? DEFAULT_BATCH_DELAY_MS) * 2,
    });

    // merge retry results back
    const retryMap = new Map(
      retryResults.map((r) => [queryKey(r.query), r]),
    );

    results = results.map((r) => {
      if (r.error) {
        const retried = retryMap.get(queryKey(r.query));
        if (retried) return retried;
      }
      return r;
    });
  }

  return results;
}

/**
 * estimate the number of RPC calls needed for a timeline query.
 * useful for giving the user a time estimate before starting.
 *
 * formula: ceil((toBlock - fromBlock) / sampleInterval) + binarySearchCalls
 * where binarySearchCalls ≈ expectedChanges * log2(sampleInterval)
 */
export function estimateCalls(
  fromBlock: bigint,
  toBlock: bigint,
  sampleInterval: bigint,
  expectedChanges: number = 5,
): { sampleCalls: number; searchCalls: number; total: number; estimatedSeconds: number } {
  const range = toBlock - fromBlock;
  const sampleCalls = Number(range / sampleInterval) + 1;
  const searchCalls = expectedChanges * Math.ceil(Math.log2(Number(sampleInterval)));
  const total = sampleCalls + searchCalls;

  // rough estimate: 10 calls/second with batching
  const estimatedSeconds = Math.ceil(total / 10);

  return { sampleCalls, searchCalls, total, estimatedSeconds };
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

function queryKey(q: BatchQuery): string {
  return `${q.address}:${q.slot}:${q.blockNumber}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
