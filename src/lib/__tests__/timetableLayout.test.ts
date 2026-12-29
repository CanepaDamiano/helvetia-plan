import { describe, expect, it } from 'vitest';
import type { ScheduleSlot } from '../../types/models';
import { layoutOverlappingSlots } from '../timetableLayout';

function makeSlot(id: string, startTime: string, endTime: string): ScheduleSlot {
  return {
    id,
    subjectId: `sub-${id}`,
    semesterId: 'sem-1',
    dayOfWeek: 1,
    startTime,
    endTime,
    weekType: 'both',
  };
}

function byId(result: ReturnType<typeof layoutOverlappingSlots>) {
  return new Map(result.map((r) => [r.slot.id, r]));
}

describe('layoutOverlappingSlots', () => {
  it('returns empty array when no slots are provided', () => {
    expect(layoutOverlappingSlots([])).toEqual([]);
  });

  it('gives non-overlapping slots full width', () => {
    const res = byId(
      layoutOverlappingSlots([
        makeSlot('a', '08:00', '10:00'),
        makeSlot('b', '10:00', '12:00'),
        makeSlot('c', '14:00', '16:00'),
      ]),
    );
    expect(res.get('a')).toMatchObject({ columnIndex: 0, columnCount: 1 });
    expect(res.get('b')).toMatchObject({ columnIndex: 0, columnCount: 1 });
    expect(res.get('c')).toMatchObject({ columnIndex: 0, columnCount: 1 });
  });

  it('places two simultaneous slots side-by-side', () => {
    const res = byId(
      layoutOverlappingSlots([
        makeSlot('a', '08:15', '10:00'),
        makeSlot('b', '08:15', '10:00'),
      ]),
    );
    expect(res.get('a')).toMatchObject({ columnIndex: 0, columnCount: 2 });
    expect(res.get('b')).toMatchObject({ columnIndex: 1, columnCount: 2 });
  });

  it('places partially overlapping slots in two columns', () => {
    const res = byId(
      layoutOverlappingSlots([
        makeSlot('a', '08:00', '10:00'),
        makeSlot('b', '09:00', '11:00'),
      ]),
    );
    expect(res.get('a')).toMatchObject({ columnIndex: 0, columnCount: 2 });
    expect(res.get('b')).toMatchObject({ columnIndex: 1, columnCount: 2 });
  });

  it('reuses a freed column in a chain of 3 slots', () => {
    const res = byId(
      layoutOverlappingSlots([
        makeSlot('a', '08:00', '10:00'),
        makeSlot('b', '09:00', '11:00'),
        makeSlot('c', '10:00', '12:00'),
      ]),
    );
    expect(res.get('a')).toMatchObject({ columnIndex: 0, columnCount: 2 });
    expect(res.get('b')).toMatchObject({ columnIndex: 1, columnCount: 2 });
    expect(res.get('c')).toMatchObject({ columnIndex: 0, columnCount: 2 });
  });

  it('places three simultaneous slots into three equal columns', () => {
    const res = byId(
      layoutOverlappingSlots([
        makeSlot('a', '10:00', '12:00'),
        makeSlot('b', '10:00', '12:00'),
        makeSlot('c', '10:00', '12:00'),
      ]),
    );
    expect(res.get('a')).toMatchObject({ columnIndex: 0, columnCount: 3 });
    expect(res.get('b')).toMatchObject({ columnIndex: 1, columnCount: 3 });
    expect(res.get('c')).toMatchObject({ columnIndex: 2, columnCount: 3 });
  });

  it('lays out independent overlap clusters separately within the same day', () => {
    const res = byId(
      layoutOverlappingSlots([
        makeSlot('m1', '08:00', '10:00'),
        makeSlot('m2', '08:30', '10:30'),
        makeSlot('pm', '14:00', '16:00'),
      ]),
    );
    expect(res.get('m1')).toMatchObject({ columnIndex: 0, columnCount: 2 });
    expect(res.get('m2')).toMatchObject({ columnIndex: 1, columnCount: 2 });
    expect(res.get('pm')).toMatchObject({ columnIndex: 0, columnCount: 1 });
  });
});
