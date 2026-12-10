import { Env, normPhone } from './util';

export type Verdict = { ok: boolean; reason?: string; code?: string };

// UAE Cabinet Resolution 56/2024 style checks: calling window 9am-6pm UAE time,
// Do Not Call list, no repeat call same day, max two attempts per week.
export function uaeHour(tz: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const h = Number(parts.find(p => p.type === 'hour')!.value) % 24;
  const m = Number(parts.find(p => p.type === 'minute')!.value);
  return { h, m, label: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
}

export async function checkOutbound(env: Env, org: { id: number; enforce_hours: number }, phone: string, isMarketing = true): Promise<Verdict> {
  const p = normPhone(phone);
  if (!/^\+\d{8,15}$/.test(p)) return { ok: false, code: 'INVALID', reason: 'Number is not valid' };
  const blocked = await env.DB.prepare('SELECT source, reason FROM blocked_numbers WHERE phone = ? AND (org_id = ? OR source = ?) LIMIT 1').bind(p, org.id, 'dncr').first<any>();
  if (blocked) return { ok: false, code: blocked.source === 'dncr' ? 'DNCR' : 'BLOCKED', reason: blocked.source === 'dncr' ? 'Number is on the Do Not Call Registry' : `Number is blocked${blocked.reason ? ': ' + blocked.reason : ''}` };
  const india = p.startsWith('+91');
  if (isMarketing && org.enforce_hours) {
    if (india) {
      const { h, label } = uaeHour('Asia/Kolkata');
      if (h < 9 || h >= 21) return { ok: false, code: 'HOURS', reason: `Outside 9am-9pm India calling window (now ${label} IST)` };
    } else {
      const { h, label } = uaeHour(env.COMPLIANCE_TZ || 'Asia/Dubai');
      if (h < 9 || h >= 18) return { ok: false, code: 'HOURS', reason: `Outside 9am-6pm UAE calling window (now ${label} UAE)` };
    }
  }
  if (isMarketing && !india) {
    const today = await env.DB.prepare(`SELECT COUNT(*) c FROM calls WHERE party = ? AND direction = 'outbound' AND status != 'blocked' AND date(started_at) = date('now')`).bind(p).first<any>();
    if (today.c >= 1) return { ok: false, code: 'DAILY', reason: 'Already called this number today (max 1 call per day)' };
    const week = await env.DB.prepare(`SELECT COUNT(*) c FROM calls WHERE party = ? AND direction = 'outbound' AND status IN ('missed','failed','voicemail') AND started_at >= datetime('now','-7 day')`).bind(p).first<any>();
    if (week.c >= 2) return { ok: false, code: 'WEEKLY', reason: 'Already tried twice this week without an answer' };
  }
  return { ok: true };
}

// Predictive pacing: dial more lines when answer rate is low, but keep abandon rate under 3%.
export function pacing(answerRate: number, abandonRate: number, agentsFree: number) {
  const ar = Math.max(0.15, Math.min(1, answerRate || 0.35));
  let ratio = Math.min(3, 1 / ar);
  if (abandonRate > 0.03) ratio = Math.max(1, ratio * 0.7);
  return { ratio: Number(ratio.toFixed(2)), linesToDial: Math.max(0, Math.round(agentsFree * ratio)), abandonCap: 0.03 };
}
