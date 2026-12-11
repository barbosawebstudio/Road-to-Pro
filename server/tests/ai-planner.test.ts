import {describe,expect,it} from 'vitest';
import {seedPlan} from '../../shared/seed';
import {previewIdeas, validateIdea, validateAiRequest} from '../src/ai-planner';
const idea = {title:'Passing mechanics',kind:'field' as const,preferredDay:0,duration:40,intensity:'moderate' as const,objective:'Improve scanning',exercises:['Scan and receive for 10 minutes','Pass to targets for 15 minutes'],rationale:'Technical rehearsal'};
describe('AI workout scheduling guardrails',()=>{
  it('does not modify fixed or completed sessions',()=>{
    const plan=seedPlan();const old=JSON.stringify(plan.sessions);const proposal=previewIdeas({...plan,weekStart:'2026-11-16'},[idea],'demo','test');
    expect(JSON.stringify(plan.sessions)).toBe(old);
    expect(proposal.suggestions).toHaveLength(1);
    expect(proposal.suggestions[0].session?.kind).toBe('field');
    expect(proposal.suggestions[0].session?.time).toBe(plan.rules.afternoon);
  });
  it('flags workouts when all days blocked',()=>{
    const plan=seedPlan();plan.rules.blockedDays=[0,1,2,3,4,5,6];
    const preview=previewIdeas({...plan,weekStart:'2026-11-16'},[idea],'demo','test');
    expect(preview.suggestions[0].flagged).toBe(true);
    expect(preview.suggestions[0].session).toBeNull();
  });
  it('rejects malformed output and user requests',()=>{
    expect(()=>validateIdea({...idea,kind:'match'})).toThrow();
    expect(()=>validateAiRequest({position:'invalid',goal:'speed',notes:''})).toThrow();
  });
});
