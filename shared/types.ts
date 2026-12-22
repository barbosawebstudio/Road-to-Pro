export type Kind = 'match' | 'practice' | 'strength' | 'prehab' | 'field';
export type Status = 'planned' | 'completed' | 'canceled';
export type Intensity = 'low' | 'moderate' | 'high';

import type { ProgramInput, ProgramRecord } from './program';

export type SoloFor = 'practice' | 'match';
export type WorkoutDetails = { local?: import('./prescription').Recipe; morningOnly?: boolean; doubleDayAddition?: boolean; soloFor?: SoloFor; replacedByFixtureId?: string; objective: string; exercises: string[]; rationale: string; phase: string; weekNumber: number; progression: string; programId: string };

export type Session = {
  id: string;
  title: string;
  kind: Kind;
  day: number; // 0 = Monday, 6 = Sunday
  time: string; // HH:mm, local to this demo week
  duration: number; // minutes
  status: Status;
  fixed: boolean;
  intensity: Intensity;
  details?: WorkoutDetails;
  result?: import('./performance').SessionResult;
};

export type Rules = {
  morning: string;
  afternoon: string;
  matchBufferDays: number;
  maxDailyMinutes: number;
  blockedDays: number[];
  unavailable?: { days: number[]; start: string; end: string } | null;
};

export type Change = {
  weekStart?: string;
  id: string;
  before: Session | null;
  after: Session | null;
  reason: string;
};

export type HistoryEntry = {
  at: string;
  weekStart?: string;
  note: string;
  changes: Change[];
};

export type Preview = {
  previewId?: string;
  relatedWeeks?: Record<string, Session[]>;
  baseVersion: number;
  weekStart?: string;
  proposed: Session[];
  changes: Change[];
  warnings: string[];
};

export type Plan = {
  coachingProfile?: Omit<ProgramInput, 'startWeek'>;
  readiness?: Record<string, import('./readiness').Readiness>;
  version: number;
  weekStart?: string;
  weeks?: Record<string, Session[]>;
  rules: Rules;
  sessions: Session[];
  history: HistoryEntry[];
  programs?: ProgramRecord[];
};

export type PublicConfig = ({ mode: 'demo' | 'legacy' } | { mode: 'accounts'; url: string; publishableKey: string }) & { aiConfigured?: boolean; supportEmail?: string };
