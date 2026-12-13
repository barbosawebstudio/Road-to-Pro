import React from 'react';
import type { Plan } from '../../shared/types';
import { addDays, dateLabel } from '../../shared/calendar';
import { preferenceLabels } from '../../shared/readiness';
import { Activity, ArrowRight, CalendarDays, Dumbbell, Footprints, Target, Layers3, ShieldCheck } from 'lucide-react';

export function BrandMark() {
  return <span className="rtp-mark" aria-hidden="true"><i/><i/></span>;
}
function Photo({ name }: { name: 'hero' | 'speed' | 'strength' | 'field' }) {
  return <img className="rtp-photo" alt="" aria-hidden="true" src={'/visuals/' + name + '.jpg'} decoding="async" loading={name === 'hero' ? 'eager' : 'lazy'} onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />;
}
export function AuthShowcase() {
  return <aside className="rtp-auth-showcase">
    <Photo name="hero"/>
    <div className="rtp-auth-content">
      <div className="rtp-wordmark"><BrandMark/> Road to Pro</div>
      <div className="rtp-auth-message"><span className="rtp-kicker">ATHLETE PERFORMANCE · LIVE BETA</span>
        <h2>Train like a pro.<br/>Track everything.</h2>
        <p>Your training, readiness and progress — together in one private workspace.</p>
        <div className="rtp-feature-list">
          <span><Layers3 size={19}/> 4–12 week training programs</span>
          <span><CalendarDays size={19}/> Adaptive weekly calendar</span>
          <span><Activity size={19}/> Daily readiness and progress</span>
          <span><ShieldCheck size={19}/> Personal athlete account</span>
        </div>
      </div>
      <div className="rtp-auth-footer">PLAN WITH PURPOSE. TRAIN WITH INTENT.</div>
    </div>
  </aside>;
}
export function DashboardHero({ firstName, onProgram, onReadiness }: { firstName?: string; onProgram: () => void; onReadiness: () => void }) {
  return <section className="rtp-dashboard-hero" aria-label="Athlete welcome">
    <Photo name="hero"/>
    <div className="rtp-hero-content"><span className="rtp-kicker">YOUR ROAD TO PRO</span>
      <h2>{firstName ? 'Welcome, ' + firstName + '.' : 'Train with purpose.'}</h2>
      <p>Build your plan, manage your workload and keep moving forward.</p>
      <div className="rtp-hero-actions"><button className="rtp-lime" onClick={onProgram}>Build a training plan <ArrowRight size={17}/></button>
      <button className="rtp-ghost" onClick={onReadiness}>Review readiness <Activity size={17}/></button></div>
    </div>
  </section>;
}
export function TrainingFocus({ onProgram, onWorkouts }: { onProgram: () => void; onWorkouts: () => void }) {
  const items = [
    { name:'strength' as const, title:'Strength', text:'Build strength and power for the pitch.', icon:Dumbbell, action:onProgram, label:'Explore strength programming' },
    { name:'speed' as const, title:'Speed & agility', text:'Plan acceleration and movement work.', icon:Footprints, action:onWorkouts, label:'Explore speed workouts' },
    { name:'field' as const, title:'Field work', text:'Develop football-specific conditioning.', icon:Target, action:onWorkouts, label:'Explore field workouts' },
  ];
  return <section className="rtp-focus" aria-label="Training focus">
    <div className="rtp-section-heading"><div><span className="eyebrow">BUILD YOUR GAME</span><h2>Training focus</h2></div><button className="secondary" onClick={onProgram}>Explore programs <ArrowRight size={16}/></button></div>
    <div className="rtp-focus-grid">{items.map(item => <button type="button" key={item.name} className="rtp-focus-card" aria-label={item.label} onClick={item.action}>
      <Photo name={item.name}/><span className="rtp-focus-content"><item.icon size={22}/><strong>{item.title}</strong><span>{item.text}</span><ArrowRight className="rtp-focus-arrow" size={19}/></span>
    </button>)}</div>
  </section>;
}

export function WeekSnapshot({ plan, week, today, onReadiness }: { plan: Plan; week: string; today: string; onReadiness: () => void }) {
  const sessions = plan.sessions.filter(s => s.status !== 'canceled');
  const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const volumes = days.map((day,i) => ({ day, minutes:sessions.filter(s=>s.day===i).reduce((n,s)=>n+s.duration,0) }));
  const max = Math.max(60,...volumes.map(d=>d.minutes));
  const checkIns = Object.entries(plan.readiness ?? {}).filter(([date])=>date>=week && date<=addDays(week,6)).sort(([a],[b])=>b.localeCompare(a));
  const latest = checkIns[0];
  const upcoming = sessions.filter(s=>s.status==='planned' && addDays(week,s.day)>=today).sort((a,b)=>a.day-b.day || a.time.localeCompare(b.time)).slice(0,3);
  return <section className="rtp-insights" aria-label="Weekly performance overview">
    <div className="panel rtp-insight"><h2>Weekly training volume</h2><p>Scheduled minutes by day</p>
      <div className="rtp-bars" aria-label="Scheduled minutes by day">{volumes.map(d=><div key={d.day}><span>{d.minutes}</span><div className="rtp-bar-track"><i style={{height:(100*d.minutes/max)+'%'}}/></div><span>{d.day}</span></div>)}</div>
      <p className="rtp-insight-note">{volumes.reduce((n,d)=>n+d.minutes,0)} scheduled minutes · selected week</p>
    </div>
    <div className="panel rtp-insight"><h2>Readiness</h2><p>Latest check-in for this week</p>
      {latest ? <><p className="rtp-checkin-date">{dateLabel(latest[0])}</p><dl className="rtp-readiness-values"><div><dt>Sleep</dt><dd>{latest[1].sleepHours} h</dd></div><div><dt>Fatigue</dt><dd>{latest[1].fatigue}/5</dd></div><div><dt>Soreness</dt><dd>{latest[1].soreness}/5</dd></div></dl><p>{preferenceLabels[latest[1].preference]}</p></> : <p className="rtp-insight-empty">No check-in recorded yet. Log how you feel to guide your training.</p>}
      <button className="secondary" onClick={onReadiness}>Open check-in <ArrowRight size={15}/></button>
    </div>
    <div className="panel rtp-insight"><h2>Upcoming sessions</h2><p>Planned in the selected week</p>
      {upcoming.length ? <ul className="rtp-upcoming">{upcoming.map(s=><li key={s.id}><strong>{s.title}</strong><span>{days[s.day]} · {s.time} · {s.duration} min</span></li>)}</ul> : <p className="rtp-insight-empty">No upcoming sessions in this week.</p>}
    </div>
  </section>;
}
