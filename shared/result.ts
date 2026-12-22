export type SessionResult = { minutes: number; rpe: number; skillScore?: number; loadLb?: number; intervalMeters?: number; sprintSeconds?: number; jumpCm?: number };

export function isSessionResult(value: unknown): value is SessionResult {
  const v = value as SessionResult | undefined;
  return !!v && Number.isInteger(v.minutes) && v.minutes > 0 && v.minutes <= 480 &&
    Number.isInteger(v.rpe) && v.rpe >= 0 && v.rpe <= 10 &&
    (v.skillScore === undefined || (Number.isInteger(v.skillScore) && v.skillScore >= 0 && v.skillScore <= 20)) &&
    (v.intervalMeters === undefined || (Number.isInteger(v.intervalMeters) && v.intervalMeters > 0 && v.intervalMeters <= 1800)) &&
    (v.jumpCm === undefined || (Number.isInteger(v.jumpCm) && v.jumpCm > 0 && v.jumpCm <= 500)) &&
    (v.sprintSeconds === undefined || (Number.isFinite(v.sprintSeconds) && v.sprintSeconds >= 0.5 && v.sprintSeconds <= 20)) &&
    (v.loadLb === undefined || (Number.isFinite(v.loadLb) && v.loadLb >= 0 && v.loadLb <= 2000));
}
