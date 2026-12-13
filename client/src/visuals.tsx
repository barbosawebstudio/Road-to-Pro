import React from 'react';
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
