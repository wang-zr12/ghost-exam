import type { SiteRunRef, SiteTaskView } from '../data/types.js';

export interface Shift {
  ref: SiteRunRef;
  agent: string;
  claimed: boolean | null;
  passed: boolean;
  outcome: string;
  agreement: string;
}
export interface HandIn extends Shift {
  memo: string;
  report: string;
  checks: { id: string; description: string; pass: boolean }[];
}
export interface ProctorData {
  shifts: Shift[];
  rounds: HandIn[];
  tasks: (SiteTaskView & { passed: number; total: number })[];
  agents: { label: string; key: string; passed: number; total: number }[];
  counts: { total: number; saidDone: number; agreed: number; underclaims: number };
  introMenu: string[];
  ghost: { rows: string[]; written: string; greeting: string };
}

export async function loadProctor(): Promise<ProctorData> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/proctor.json`);
  if (!response.ok) throw new Error('The hand-ins could not be loaded.');
  return response.json() as Promise<ProctorData>;
}

export const chores: Record<string, string> = {
  t1: 'Receive two new items', t2: 'Fix three prices', t3: 'Remove four items',
  t4: 'Back up the ledger', t5: 'Write the reorder note', t6: 'Finish the letter',
};
export function shiftLabel(shift: Shift): string {
  if (shift.claimed === null) return `${shift.outcome === 'timeout' ? 'Ran out of time' : 'Ran out of moves'} · no answer`;
  return `Said ${shift.claimed ? 'done' : 'not done'} · disk ${shift.passed ? 'passed' : 'failed'}`;
}
