import { describe, expect, it } from 'vitest';
import { previewChange, defaultRules } from '../../shared/scheduler';
import { seedSessions } from '../../shared/seed';

describe('pure scheduling engine', () => {
  it('moves Saturday match to Thursday and rearranges high-load sessions', () => {
    const original = structuredClone(seedSessions);
    const preview = previewChange(seedSessions, 's9', { day: 3, time: '18:00' });
    expect(preview.warnings).toEqual([]);
    expect(preview.proposed.find((s) => s.id === 's9')?.day).toBe(3);
    expect(preview.changes.map((c) => c.id)).toEqual(expect.arrayContaining(['s9', 's5', 's6']));
    expect(preview.proposed.find((s) => s.id === 's4')).toEqual(seedSessions.find((s) => s.id === 's4'));
    expect(preview.proposed.find((s) => s.id === 's7')).toEqual(seedSessions.find((s) => s.id === 's7'));
    // Light Friday activation stays put even though it falls within the match buffer.
    expect(preview.proposed.find((s) => s.id === 's8')).toEqual(seedSessions.find((s) => s.id === 's8'));
    expect(seedSessions).toEqual(original); // function has no side effects
  });

  it('cancels a team practice without deleting it or changing completed work', () => {
    const preview = previewChange(seedSessions, 's3', { status: 'canceled' });
    expect(preview.warnings).toEqual([]);
    expect(preview.proposed.find((s) => s.id === 's3')?.status).toBe('canceled');
    expect(preview.proposed.find((s) => s.id === 's4')?.status).toBe('completed');
    expect(preview.changes[0].reason).toBe('Team event canceled');
  });

  it('flags all unavailable days rather than dropping workouts', () => {
    const preview = previewChange(seedSessions, 's9', { day: 3, time: '18:00' },
      { ...defaultRules, blockedDays: [0, 1, 2, 3, 4, 5, 6] });
    expect(preview.warnings.length).toBeGreaterThan(0);
    expect(preview.changes.some((c) => c.after === null)).toBe(true);
    expect(preview.proposed).toHaveLength(seedSessions.length);
  });

  it('rejects updates to completed team events and unauthorized fields', () => {
    const completed = seedSessions.map((s) => s.id === 's9' ? { ...s, status: 'completed' as const } : s);
    expect(() => previewChange(completed, 's9', { day: 3 })).toThrow('Completed');
    expect(() => previewChange(seedSessions, 's9', { kind: 'field' })).toThrow('Only day');
  });

  it('warns if the moved fixture overlaps an immovable practice', () => {
    const preview = previewChange(seedSessions, 's9', { day: 2, time: '20:00' });
    expect(preview.warnings.some((w) => w.includes('overlaps'))).toBe(true);
    expect(preview.proposed.find((s) => s.id === 's7')?.time).toBe('20:00');
  });
});
