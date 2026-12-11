import type { Plan, Session } from './types';
import { defaultRules } from './scheduler';

// Demonstration week for a solo CM/CB: two team practices, six planned individual sessions,
// one completed prehab session, a Saturday match, and Sunday recovery work.
export const seedSessions: Session[] = [
  { id: 's1', title: 'Lower-body strength', kind: 'strength', day: 0, time: '04:00', duration: 60, status: 'planned', fixed: false, intensity: 'high' },
  { id: 's2', title: 'Passing & scanning', kind: 'field', day: 0, time: '13:00', duration: 75, status: 'planned', fixed: false, intensity: 'moderate' },
  { id: 's3', title: 'Team tactical practice', kind: 'practice', day: 1, time: '20:00', duration: 90, status: 'planned', fixed: true, intensity: 'high' },
  { id: 's4', title: 'Knee prehab & mobility', kind: 'prehab', day: 2, time: '04:00', duration: 35, status: 'completed', fixed: false, intensity: 'low' },
  { id: 's5', title: 'Acceleration & first touch', kind: 'field', day: 2, time: '13:00', duration: 65, status: 'planned', fixed: false, intensity: 'high' },
  { id: 's6', title: 'Upper-body strength', kind: 'strength', day: 3, time: '04:00', duration: 55, status: 'planned', fixed: false, intensity: 'high' },
  { id: 's7', title: 'Team shape & set pieces', kind: 'practice', day: 2, time: '20:00', duration: 75, status: 'planned', fixed: true, intensity: 'moderate' },
  { id: 's8', title: 'Light ball mastery & activation', kind: 'field', day: 4, time: '13:00', duration: 45, status: 'planned', fixed: false, intensity: 'low' },
  { id: 's9', title: 'Match day', kind: 'match', day: 5, time: '15:00', duration: 105, status: 'planned', fixed: true, intensity: 'high' },
  { id: 's10', title: 'Recovery mobility', kind: 'prehab', day: 6, time: '04:00', duration: 30, status: 'planned', fixed: false, intensity: 'low' },
];

export const seedPlan = (): Plan => ({
  version: 1,
  rules: { ...defaultRules, blockedDays: [] },
  sessions: seedSessions.map((s) => ({ ...s })),
  history: [],
});
