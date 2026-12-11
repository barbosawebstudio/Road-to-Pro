import { writeFileSync } from 'node:fs';
import { seedPlan } from '../../shared/seed';

const value = JSON.stringify(seedPlan()).replaceAll("'", "''");
const sql = `-- Optional local legacy demo fixture.\n` +
  `-- Existing plans are preserved when this seed is repeated.\n` +
  `insert into public.plans(id,version,payload)\n` +
  `values ('demo',1,'${value}'::jsonb)\n` +
  `on conflict(id) do nothing;\n`;
writeFileSync('supabase/demo-seed.sql', sql);
console.log('Created supabase/demo-seed.sql');
