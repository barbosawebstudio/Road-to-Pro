import React from 'react';
import { dateLabel } from '../../shared/calendar';
import { progressSeries } from '../../shared/performance';
import type { Plan } from '../../shared/types';

export function PerformancePanel({plan,week}:{plan:Plan;week:string}) {
  const series=progressSeries(plan,week);
  if (!series.length) return null;
  return <section className="panel results" aria-label="Performance benchmarks">
    <h2>Performance benchmarks</h2>
    <p>First and latest results through this week. Repeat the same setup and effort for a fair comparison.</p>
    <div className="result-grid">
      {series.map(({key,metric,first,latest,label,count,unit})=>{
        const delta=Number((latest.value-first.value).toFixed(2));
        const change=metric==='sprint' && delta!==0 ? Math.abs(delta)+' s '+(delta<0?'faster':'slower') :
          delta===0?'No change':(delta>0?'+':'')+delta+(metric==='score'?' passes':unit);
        return <article key={key}>
          <h3>{label}</h3>
          <strong>{latest.value}{unit}</strong>
          <span>{dateLabel(latest.date)}</span>
          {count>1 ? <><b>{change}</b><span>First result {first.value}{unit} · {dateLabel(first.date)}</span></> :
            <span>Baseline saved</span>}
        </article>;
      })}
    </div>
  </section>;
}

export function WorkoutSteps({steps}:{steps:string[]}) {
  return <ul className="workout-steps">{steps.map((step,i)=>{
    const clock=step.match(/ \[(\d+–\d+ min)\]$/);
    return <li key={i}>{clock ? <><b>{clock[1]}</b><span>{step.slice(0,clock.index)}</span></> : step}</li>;
  })}</ul>;
}
