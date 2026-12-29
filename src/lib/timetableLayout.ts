import type { ScheduleSlot } from '../types/models';

export interface PositionedSlot {
  slot: ScheduleSlot;
  columnIndex: number;
  columnCount: number;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Assign overlapping schedule slots within a single day into equal-width side-by-side columns.
 * Connected overlap clusters are laid out independently so non-overlapping classes stay full width.
 */
export function layoutOverlappingSlots(daySlots: ScheduleSlot[]): PositionedSlot[] {
  if (daySlots.length === 0) return [];

  const sorted = daySlots
    .map((slot) => ({
      slot,
      startMin: toMinutes(slot.startTime),
      endMin: toMinutes(slot.endTime),
    }))
    .sort((a, b) => {
      if (a.startMin !== b.startMin) return a.startMin - b.startMin;
      if (a.endMin !== b.endMin) return b.endMin - a.endMin;
      return a.slot.id.localeCompare(b.slot.id);
    });

  const clusters: Array<typeof sorted> = [];
  let currentCluster: typeof sorted = [];
  let clusterMaxEnd = -Infinity;

  for (const item of sorted) {
    if (currentCluster.length === 0) {
      currentCluster.push(item);
      clusterMaxEnd = item.endMin;
    } else if (item.startMin < clusterMaxEnd) {
      currentCluster.push(item);
      if (item.endMin > clusterMaxEnd) clusterMaxEnd = item.endMin;
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterMaxEnd = item.endMin;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: PositionedSlot[] = [];

  for (const cluster of clusters) {
    const columnEndTimes: number[] = [];
    const assigned: Array<{ slot: ScheduleSlot; columnIndex: number }> = [];

    for (const item of cluster) {
      let colIdx = columnEndTimes.findIndex((end) => end <= item.startMin);
      if (colIdx === -1) {
        colIdx = columnEndTimes.length;
        columnEndTimes.push(item.endMin);
      } else {
        columnEndTimes[colIdx] = item.endMin;
      }
      assigned.push({ slot: item.slot, columnIndex: colIdx });
    }

    const columnCount = columnEndTimes.length;
    for (const entry of assigned) {
      positioned.push({
        slot: entry.slot,
        columnIndex: entry.columnIndex,
        columnCount,
      });
    }
  }

  return positioned;
}
