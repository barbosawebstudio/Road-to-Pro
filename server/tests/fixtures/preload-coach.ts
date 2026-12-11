// Only loaded by Playwright's isolated server. No requests leave the process.
import { offlineBlueprint } from '../../src/program-planner';
import { coachingResponse } from './coach-response';
globalThis.fetch = async (url, init) => {
  if (String(url) !== 'https://api.openai.com/v1/chat/completions') throw new Error('Unexpected provider in coach test');
  const body = JSON.parse(String(init?.body));
  const { athlete } = JSON.parse(body.messages[1].content);
  const result = body.response_format.json_schema.schema.properties.coachWeeks ? coachingResponse(athlete) : offlineBlueprint(athlete);
  return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(result) } }] });
};
