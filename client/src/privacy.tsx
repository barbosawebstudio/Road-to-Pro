import React, { useState } from 'react';
import type { PublicConfig } from '../../shared/types';
import type { Plan } from '../../shared/types';

type Props = {
  mode: PublicConfig['mode'];
  aiConfigured?: boolean;
  supportEmail?: string;
  loadPlan?: () => Promise<Plan>;
};

export function Privacy({ mode, aiConfigured, supportEmail, loadPlan }: Props) {
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  async function download() {
    if (!loadPlan) return;
    setExporting(true);
    setExportMessage('');
    try {
      const plan = await loadPlan();
      const file = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'road-to-pro-training-data.json';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      setExportMessage('Your training data is ready to download.');
    } catch {
      setExportMessage('Download failed. Check your connection and try again.');
    } finally {
      setExporting(false);
    }
  }
  return <details className="privacy-panel">
    <summary>Privacy &amp; support</summary>
    {mode === 'accounts' ? <p>Supabase handles email sign-in and stores your athlete profile, calendar, notes, readiness check-ins and workout results. Your calendar is tied to your account. The service operator administers the database.</p> :
      <p>{mode === 'demo' ? 'This local demo uses a shared sample calendar. Use fictional athlete information. Restarting the server resets the sample data.' : 'This local workspace uses one shared calendar in Supabase. Use private athlete accounts for individual records.'}</p>}
    <p>{aiConfigured ? 'When you request AI workouts, the app sends training inputs to OpenAI. Depending on the planner, these include your notes, schedule, recent workload and check-ins. Leave identifying and medical details out of free text.' :
      'The coach on this installation uses built-in training rules. Workout generation runs on the app server.'}</p>
    {loadPlan && <><button className="secondary" type="button" disabled={exporting} onClick={() => void download()}>{exporting ? 'Preparing download…' : 'Download training data'}</button>
      {exportMessage && <p role="status">{exportMessage}</p>}</>}
    {supportEmail ? <p>For sign-in help or questions about your data, <a href={'mailto:' + supportEmail}>email support</a>.
      {mode === 'accounts' && <> To <a href={'mailto:' + supportEmail + '?subject=Road%20to%20Pro%20account%20deletion'}>request account deletion</a>, write from your sign-in address. Support will need to verify the account before removal.</>}</p> :
      <p>A support email has yet to be configured. If you were invited, contact the person who invited you for sign-in help or to request data removal.</p>}
  </details>;
}
