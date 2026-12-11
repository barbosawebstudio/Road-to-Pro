import React, { useState } from 'react';
import type { SessionResult } from '../../shared/performance';

export function SessionCompletion({ busy, onComplete }: { busy: boolean; onComplete: (result?: SessionResult) => void }) {
  const [minutes, setMinutes] = useState('');
  const [effort, setEffort] = useState('');
  return <details className="completion"><summary>Log result</summary>
    <form onSubmit={e => { e.preventDefault(); onComplete(minutes && effort ? { minutes: Number(minutes), rpe: Number(effort) } : undefined); }}>
      <label className="field-label">Actual minutes<input type="number" min="1" max="480" step="1" required={!!effort} value={minutes} onChange={e => setMinutes(e.target.value)}/></label>
      <label className="field-label">Session effort, 0–10<input type="number" min="0" max="10" step="1" required={!!minutes} value={effort} onChange={e => setEffort(e.target.value)}/></label>
      <small>Enter both to measure load, or skip both.</small><button type="submit" disabled={busy}>Mark complete</button>
    </form>
  </details>;
}
