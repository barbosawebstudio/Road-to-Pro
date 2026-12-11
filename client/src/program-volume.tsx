import React from 'react';
import type { ProgramPreview } from '../../shared/program';

export function ProgramVolume({preview,selection}:{preview:ProgramPreview;selection:string[]}) {
  const selected = new Set(selection);
  const weeks = preview.weeks.map(w => {
    const sessions = w.suggestions.flatMap(item => item.type === 'workout' && item.session && selected.has(item.id) ? [item.session] : []);
    const total = sessions.reduce((n,s)=>n+s.duration,0);
    const field = sessions.filter(s=>s.kind==='field').reduce((n,s)=>n+s.duration,0);
    return { total, field, number:w.number, phase:w.phase };
  });
  const peak = Math.max(1,...weeks.map(w => w.total));
  function openWeek(number: number) {
    const target = document.getElementById('program-week-' + number) as HTMLDetailsElement | null;
    if (!target) return;
    target.open = true;
    target.querySelector('summary')?.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  }
  return <section className="volume" aria-label="Selected training minutes">
    <div><h3>Weekly training minutes</h3><div className="volume-key"><span>Strength &amp; prehab</span><span>Field</span></div></div>
    <div className="volume-plot">{weeks.map(({number,field,total,phase})=>{
      const label = 'Week ' + number + ', ' + phase + ', ' + (total-field) + ' min physical, ' + field + ' min field';
      return <button key={number} type="button" title={label} aria-label={label} onClick={()=>openWeek(number)}>
        <strong>{total}</strong><span className="volume-stack"><i style={{height:(100*field/peak)+'%'}}/><i style={{height:(100*(total-field)/peak)+'%'}}/></span>
        <b>W{number}</b>
      </button>;
    })}</div>
    <p>Checked individual workouts only. Select a bar to review that week. Every fourth week is lighter.</p>
  </section>;
}
