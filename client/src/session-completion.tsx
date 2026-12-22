import React, { useState } from 'react';
import type { SessionResult } from '../../shared/performance';

const measurements = {
  sprint: { label:'First 10 m time (seconds, optional; same start and timing method)', min:0.5, max:20, step:0.01, field:'sprintSeconds' },
  weight: { label:'Main lift load (lb, total external weight)', min:0, max:2000, step:'any', field:'loadLb' },
  score: { label:'Clean passes out of 20', min:0, max:20, step:1, field:'skillScore' },
  distance: { label:'Distance in first 4-minute block (meters)', min:1, max:1800, step:1, field:'intervalMeters' },
} as const;

type Props = { busy:boolean; metric?:keyof typeof measurements; onComplete:(result?:SessionResult)=>void };

export function SessionCompletion({busy, onComplete, metric}:Props) {
  const [minutes, setMinutes] = useState('');
  const [effort, setEffort] = useState('');
  const [measure, setMeasure] = useState('');
  const config = metric && measurements[metric];
  const hasValue = !!config && measure !== '';
  function submit(event:React.FormEvent) {
    event.preventDefault();
    if (!minutes || !effort) return onComplete();
    const result:SessionResult = {minutes:Number(minutes),rpe:Number(effort)};
    if (config && hasValue) result[config.field] = Number(measure);
    onComplete(result);
  }
  return <details className="completion"><summary>Log result</summary>
    <form onSubmit={submit}>
      <label className="field-label">Actual minutes<input type="number" min="1" max="480" step="1" required={!!effort || hasValue} value={minutes} onChange={e=>setMinutes(e.target.value)}/></label>
      <label className="field-label">Session effort, 0–10<input type="number" min="0" max="10" step="1" required={!!minutes || hasValue} value={effort} onChange={e=>setEffort(e.target.value)}/></label>
      {config && <label className="field-label">{config.label}<input type="number" min={config.min} max={config.max} step={config.step} value={measure} onChange={e=>setMeasure(e.target.value)}/></label>}
      <small>Enter minutes and effort to track progress. You can also mark the session complete without measurements.</small>
      <button type="submit" disabled={busy}>Mark complete</button>
    </form>
  </details>;
}
