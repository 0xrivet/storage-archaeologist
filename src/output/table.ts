import type { StorageChange, SlotTimeline } from '../types.js';

/**
 * column definition for the table renderer.
 * width is in characters. content is extracted from each row.
 */
interface Column<T> {
  header: string;
  width: number;
  align?: 'left' | 'right';
  extract: (row: T) => string;
}

/**
 * format a block number with locale-aware comma separators.
 * 18234567 → "18,234,567"
 */
export function formatBlock(block: bigint): string {
  return block.toLocaleString('en-US');
}

/**
 * format a unix timestamp as a readable date string.
 * 1697378580 → "2023-10-15 14:23"
 */
export function formatDate(timestamp?: number): string {
  if (!timestamp) return '—';
  const d = new Date(timestamp * 1000);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hours = String(d.getUTCHours()).padStart(2, '0');
  const minutes = String(d.getUTCMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hours}:${minutes}`;
}

/**
 * render a table with columns, separator line, and rows.
 *
 * produces output like:
 *   Block        Date                 Implementation
 *   ─────────────────────────────────────────────────
 *   18,234,567   2023-10-15 14:23    0xabc...def
 *   19,012,345   2024-01-08 09:45    0x789...012  ← upgrade
 */
export function renderTable<T>(columns: Column<T>[], rows: T[]): string {
  const lines: string[] = [];

  // header
  const headerLine = columns
    .map((col) => col.header.padEnd(col.width))
    .join(' ');
  lines.push(headerLine);

  // separator
  const totalWidth = columns.reduce((sum, col) => sum + col.width + 1, -1);
  lines.push('─'.repeat(totalWidth));

  // rows
  for (const row of rows) {
    const cells = columns.map((col) => {
      const value = col.extract(row);
      return col.align === 'right'
        ? value.padStart(col.width)
        : value.padEnd(col.width);
    });
    lines.push(cells.join(' '));
  }

  return lines.join('\n');
}

/**
 * render a storage change timeline as a formatted table.
 * shows block number, date, old value, and new value for each change.
 */
export function renderChangeTable(
  timeline: SlotTimeline,
  options?: {
    showRawValues?: boolean;
    valueFormatter?: (value: string) => string;
    annotate?: (change: StorageChange, index: number) => string | undefined;
  },
): string {
  const formatter = options?.valueFormatter ?? ((v: string) => v);
  const showRaw = options?.showRawValues ?? false;

  interface Row {
    change: StorageChange;
    index: number;
  }

  const rows: Row[] = timeline.changes.map((change, index) => ({
    change,
    index,
  }));

  const columns: Column<Row>[] = [
    {
      header: 'Block',
      width: 14,
      extract: (row) => formatBlock(row.change.changedAtBlock),
    },
    {
      header: 'Date',
      width: 20,
      extract: (row) => formatDate(row.change.timestamp),
    },
  ];

  if (showRaw) {
    columns.push(
      {
        header: 'Old Value',
        width: 18,
        extract: (row) => formatter(row.change.previousValue),
      },
      {
        header: 'New Value',
        width: 18,
        extract: (row) => {
          const val = formatter(row.change.newValue);
          const annotation = options?.annotate?.(row.change, row.index);
          return annotation ? `${val}  ${annotation}` : val;
        },
      },
    );
  } else {
    columns.push({
      header: 'Value',
      width: 18,
      extract: (row) => {
        const val = formatter(row.change.newValue);
        const annotation = options?.annotate?.(row.change, row.index);
        return annotation ? `${val}  ${annotation}` : val;
      },
    });
  }

  return renderTable(columns, rows);
}

/**
 * render a proxy upgrade history as a table.
 * specifically formatted for implementation address changes.
 */
export function renderProxyTable(
  timeline: SlotTimeline,
  options?: {
    addressFormatter?: (hex: string) => string;
  },
): string {
  const fmt = options?.addressFormatter ?? shortAddr;

  const columns: Column<{ change: StorageChange; index: number }>[] = [
    {
      header: 'Block',
      width: 14,
      extract: (row) => formatBlock(row.change.changedAtBlock),
    },
    {
      header: 'Date',
      width: 20,
      extract: (row) => formatDate(row.change.timestamp),
    },
    {
      header: 'Implementation',
      width: 20,
      extract: (row) => {
        const addr = fmt(row.change.newValue);
        const hour = row.change.timestamp
          ? new Date(row.change.timestamp * 1000).getUTCHours()
          : 12;

        if (row.index === 0) return addr;

        // flag suspicious hours
        if (hour >= 0 && hour < 6) {
          const h = String(hour).padStart(2, '0');
          const m = String(new Date(row.change.timestamp! * 1000).getUTCMinutes()).padStart(2, '0');
          return `${addr}  ← upgrade (${h}:${m} UTC — worth investigating)`;
        }

        return `${addr}  ← upgrade`;
      },
    },
  ];

  const rows = timeline.changes.map((change, index) => ({ change, index }));
  return renderTable(columns, rows);
}

/**
 * render a summary line showing the scan range and number of changes.
 */
export function renderSummary(timeline: SlotTimeline): string {
  const fromBlock = formatBlock(timeline.firstKnownBlock);
  const toBlock = formatBlock(timeline.lastKnownBlock);
  const count = timeline.changes.length;
  const noun = count === 1 ? 'change' : 'changes';
  return `${count} ${noun} found between block ${fromBlock} and ${toBlock}`;
}

/**
 * abbreviate a 32-byte hex value to show first and last bytes.
 * 0x000000000000000000000000abcdef1234567890abcdef1234567890abcdef12
 * → 0xabc...f12
 */
function shortAddr(hex: string): string {
  // extract lower 40 chars (20 bytes = address)
  const addr = hex.slice(-40);
  if (addr === '0'.repeat(40)) return '0x0 (empty)';
  return `0x${addr.slice(0, 3)}...${addr.slice(-3)}`;
}
