import React, { useState } from 'react';
import type { Plan } from '../../shared/types';
import { weeklyPerformance } from '../../shared/performance';
import { addDays, dateLabel } from '../../shared/calendar';
import { preferenceLabels, readinessAllows, type Readiness } from '../../shared/readiness';

export function CheckIn({ plan, week, today, save, busy }: { plan: Plan; week: string; today: string;
  busy: boolean; save: (date: string, entry: Readiness) => void }) {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const [date, setDate] = useState(dates.includes(today) ? today : week);
  const logged = Object.entries(plan.readiness ?? {}).filter(([d]) => dates.includes(d)).sort(([a], [b]) => a.localeCompare(b));
  const stats = weeklyPerformance(plan.sessions);
  const toReview = plan.sessions.filter(s => s.status === 'planned' && !s.fixed && !readinessAllows(plan, week, s));
  return <>
    <section className="panel"><div className="panel-heading"><div><h2>Daily check-in</h2><p>Record how you feel and choose the training you want the planner to offer today.</p></div></div>
      <label className="field-label check-date">Training date<select value={date} onChange={e => setDate(e.target.value)}>{dates.map(d => <option key={d} value={d}>{dateLabel(d)}</option>)}</select></label>
      <CheckInForm key={date} saved={plan.readiness?.[date]} busy={busy} onSave={entry => save(date, entry)}/>
    </section>
    <section className="panel"><div className="panel-heading"><div><h2>Week in review</h2><p>{dateLabel(week)} – {dateLabel(dates[6])}</p></div></div>
      <div className="review-totals"><span><b>{logged.length} / 7</b> check-ins</span><span><b>{stats.completed}</b> completed sessions</span>
        <span><b>{stats.minutes === null ? '—' : stats.minutes + ' min'}</b> actual training</span><span><b>{stats.load === null ? '—' : stats.load + ' AU'}</b> recorded session load</span></div>
      <p className="fineprint">{stats.recorded} of {stats.completed} completed sessions have load data. Multiply actual minutes by perceived effort (0–10) for each session, then add the results for the week.</p>
      {!!toReview.length && <div className="program-alert">Your saved calendar includes sessions outside your selected training preference. Review {toReview.map(s => s.title).join(', ')} in the calendar.</div>}
      {logged.length > 0 && <div className="check-table"><table><caption>Recorded readiness</caption><thead><tr><th>Date</th><th>Sleep</th><th>Fatigue</th><th>Soreness</th><th>Preference</th></tr></thead>
        <tbody>{logged.map(([day, entry]) => <tr key={day}><th>{dateLabel(day)}</th><td>{entry.sleepHours} h</td><td>{entry.fatigue}/5</td><td>{entry.soreness}/5</td><td>{preferenceLabels[entry.preference]}</td></tr>)}</tbody></table></div>}
    </section>
  </>;
}

function CheckInForm({ saved, busy, onSave }: { saved?: Readiness; busy: boolean; onSave: (entry: Readiness) => void }) {
  const [sleep, setSleep] = useState(saved?.sleepHours.toString() ?? '');
  const [fatigue, setFatigue] = useState(saved?.fatigue.toString() ?? '');
  const [soreness, setSoreness] = useState(saved?.soreness.toString() ?? '');
  const [preference, setPreference] = useState<Readiness['preference']>(saved?.preference ?? 'usual');
  const ratingOptions = <><option value="">Choose a rating</option>{[1, 2, 3, 4, 5].map(v => <option key={v} value={v}>{v}{v === 1 ? ' · Very low' : v === 5 ? ' · Very high' : ''}</option>)}</>;
  return <form onSubmit={e => { e.preventDefault(); onSave({ sleepHours: Number(sleep), fatigue: Number(fatigue), soreness: Number(soreness), preference }); }}>
    <div className="form-grid"><label className="field-label">Hours slept<input type="number" min="0" max="24" step="0.1" required value={sleep} onChange={e => setSleep(e.target.value)}/></label>
      <label className="field-label">Fatigue<select required value={fatigue} onChange={e => setFatigue(e.target.value)}>{ratingOptions}</select></label>
      <label className="field-label">Muscle soreness<select required value={soreness} onChange={e => setSoreness(e.target.value)}>{ratingOptions}</select></label>
      <label className="field-label">Training preference<select value={preference} onChange={e => setPreference(e.target.value as Readiness['preference'])}>
        {Object.entries(preferenceLabels).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></label></div>
    <p className="fineprint">Your preference guides individual workout placement for this date. Review any previously booked sessions in your calendar.</p>
    <div className="actions"><button className="primary" disabled={busy}>{saved ? 'Update check-in' : 'Save check-in'}</button></div>
  </form>;
}
