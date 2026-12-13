import React, {useEffect, useState} from 'react';

export function GateCue() {
  const [running,setRunning] = useState(false);
  const [side,setSide] = useState<'Left'|'Right'>('Left');
  useEffect(() => {
    if (!running) return;
    const choose = () => setSide(Math.random() < .5 ? 'Left' : 'Right');
    choose();
    const timer = window.setInterval(choose,4000);
    return () => window.clearInterval(timer);
  },[running]);
  return <div className="gate-cue">
    <button type="button" className="secondary" onClick={()=>setRunning(!running)}>{running?'Stop gate cue':'Start gate cue'}</button>
    {running && <><output aria-live="off">{side==='Left'?'←':'→'} {side}</output>
      <small>Set your screen beside the feed. Glance before receiving. The target is drawn every four seconds.</small></>}
  </div>;
}
