import { Env, hashPassword } from './util';

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ts = (d: Date) => d.toISOString().slice(0, 19).replace('T', ' ');

export async function seedIfEmpty(env: Env) {
  const has = await env.DB.prepare('SELECT COUNT(*) c FROM users').first<any>();
  if (has.c > 0) return false;
  const db = env.DB; const R = rng(42); const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  const pw = await hashPassword('Demo@12345');
  await db.batch([
    db.prepare(`INSERT INTO orgs (id,parent_id,type,name,kyc_status) VALUES (1,NULL,'agency','Gulf Voice Agency','approved'),(2,1,'organization','Demo Trading LLC','approved')`),
    db.prepare(`INSERT INTO teams (id,org_id,name) VALUES (1,2,'Sales Dubai'),(2,2,'Support Abu Dhabi')`),
    db.prepare(`INSERT INTO users (id,org_id,team_id,name,email,password_hash,role,extension,avatar_color) VALUES
      (1,1,NULL,'Agency Owner','owner@gulfdial.test',?1,'super_admin','27100','#7c3aed'),
      (2,2,NULL,'Org Admin','admin@demo.test',?1,'admin','27101','#0f9d8a'),
      (3,2,1,'Sara Manager','manager@demo.test',?1,'manager','27102','#d97706'),
      (4,2,1,'Omar Agent','agent@demo.test',?1,'agent','27103','#2563eb'),
      (5,2,2,'Layla Agent','agent2@demo.test',?1,'agent','27104','#db2777')`).bind(pw),
    db.prepare(`INSERT INTO virtual_numbers (id,org_id,number,label,type,team_id,trade_licence_ref) VALUES
      (1,2,'+97140000101','Dubai sales line','local',1,'DED-100234'),(2,2,'+97120000102','Abu Dhabi support','local',2,'DED-100234'),(3,2,'+971800000103','Toll free','toll_free',NULL,'DED-100234')`),
    db.prepare(`INSERT INTO dispositions (org_id,name,kind) VALUES (2,'Interested','positive'),(2,'Sale closed','positive'),(2,'Callback requested','neutral'),(2,'Voicemail left','neutral'),(2,'Not interested','negative'),(2,'Wrong number','negative'),(2,'Do not call','dnc')`),
    db.prepare(`INSERT INTO lead_stages (org_id,name,position) VALUES (2,'New',0),(2,'Contacted',1),(2,'Qualified',2),(2,'Proposal',3),(2,'Won',4),(2,'Lost',5)`),
    db.prepare(`INSERT INTO lead_sources (org_id,name) VALUES (2,'Website'),(2,'WhatsApp'),(2,'Referral'),(2,'Cold call'),(2,'Expo')`),
    db.prepare(`INSERT INTO break_reasons (org_id,name) VALUES (2,'Lunch'),(2,'Prayer'),(2,'Training'),(2,'Meeting')`),
    db.prepare(`INSERT INTO blocked_numbers (org_id,phone,reason,source) VALUES (2,'+971501110001','Customer asked to stop','internal'),(2,'+971501110002','Competitor','internal'),(0,'+971502220001','Registered with national registry','dncr'),(0,'+971502220002','Registered with national registry','dncr'),(0,'+971502220003','Registered with national registry','dncr')`),
  ]);

  const first = ['Ahmed','Fatima','Khalid','Mariam','Yusuf','Noor','Hassan','Aisha','Tariq','Huda','Rashid','Salma','Zayed','Maha','Faisal','Lina','Hamad','Reem','Saeed','Dana','Majid','Amal','Nasser','Rana'];
  const last = ['Al Mansoori','Al Hashimi','Khan','Nair','Haddad','Al Suwaidi','Iyer','Farouk','Al Ketbi','Shah'];
  const comp = ['Falcon Logistics','Palm Interiors','Oasis Foods','Desert Rose Trading','Marina Tech','Gulf Star Travel','Noor Clinics','Skyline Realty'];
  const leads: any[] = [];
  for (let i = 0; i < 24; i++) {
    const phone = '+97150' + String(3000000 + i * 137).padStart(7, '0');
    leads.push(db.prepare('INSERT INTO leads (org_id,name,phone,email,company,stage_id,source_id,owner_id) VALUES (2,?,?,?,?,?,?,?)')
      .bind(`${first[i]} ${pick(last)}`, phone, `${first[i].toLowerCase()}@example.test`, pick(comp), 1 + Math.floor(R() * 6), 1 + Math.floor(R() * 5), pick([4, 5])));
  }
  await db.batch(leads);

  await db.batch([
    db.prepare(`INSERT INTO campaigns (id,org_id,name,type,status,number_id,created_by) VALUES (1,2,'Renewals - manual','manual','running',1,2),(2,2,'Spring offer - progressive','progressive','running',1,2),(3,2,'Cold outreach - predictive','predictive','draft',2,2)`),
    db.prepare(`INSERT INTO campaign_agents (campaign_id,user_id) VALUES (1,4),(1,5),(2,4),(2,5),(3,4)`),
  ]);
  const cc: any[] = [];
  for (let c = 1; c <= 3; c++) for (let i = 0; i < 10; i++) {
    const idx = (c * 7 + i * 3) % 24;
    cc.push(db.prepare('INSERT INTO campaign_contacts (campaign_id,name,phone) VALUES (?,?,?)').bind(c, `${first[idx]} ${last[i % last.length]}`, '+97150' + String(3000000 + idx * 137).padStart(7, '0')));
  }
  await db.batch(cc);

  const disp = ['Interested','Sale closed','Callback requested','Voicemail left','Not interested','Wrong number'];
  const now = Date.now(); const calls: any[] = [];
  for (let d = 13; d >= 0; d--) {
    const n = 8 + Math.floor(R() * 10);
    for (let k = 0; k < n; k++) {
      const when = new Date(now - d * 86400000); when.setUTCHours(5 + Math.floor(R() * 9), Math.floor(R() * 60), Math.floor(R() * 60));
      if (d === 0 && when.getTime() > now) continue;
      const inbound = R() < 0.3; const type = inbound ? 'inbound' : pick(['manual','manual','progressive','predictive']);
      const roll = R(); const status = inbound ? (roll < 0.2 ? 'missed' : 'completed') : roll < 0.55 ? 'completed' : roll < 0.75 ? 'missed' : roll < 0.85 ? 'voicemail' : 'failed';
      const talk = status === 'completed' ? 20 + Math.floor(R() * 420) : 0;
      const li = Math.floor(R() * 24); const phone = '+97150' + String(3000000 + li * 137).padStart(7, '0');
      calls.push(db.prepare(`INSERT INTO calls (org_id,user_id,contact_name,party,direction,call_type,virtual_number,status,disposition,talk_seconds,disconnected_by,hangup_cause,started_at,ended_at,recording_notice)
        VALUES (2,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`).bind(pick([4, 5]), first[li], phone, inbound ? 'inbound' : 'outbound', type, pick(['+97140000101','+97120000102']), status,
        status === 'completed' ? pick(disp) : null, talk, status === 'completed' ? pick(['customer','agent']) : null, status === 'failed' ? '38 Network out of order' : status === 'completed' ? '16 Normal clearing' : '19 No answer', ts(when), ts(new Date(when.getTime() + talk * 1000 + 12000))));
    }
  }
  await db.batch(calls);

  const today = new Date(); const t = (h: number, add = 0) => { const x = new Date(today.getTime() + add * 86400000); x.setUTCHours(h, 0, 0); return ts(x); };
  await db.batch([
    db.prepare(`INSERT INTO tasks (org_id,user_id,title,type,due_at,lead_id) VALUES (2,4,'Call Falcon Logistics about renewal','call',?,1),(2,4,'Send quote to Palm Interiors','email',?,2),(2,4,'Product demo with Oasis Foods','meeting',?,3),(2,4,'Follow up: Noor Clinics','follow_up',?,4)`).bind(t(7), t(9), t(11, 1), t(6, 2)),
    db.prepare(`INSERT INTO notifications (user_id,kind,body) VALUES (4,'missed','Missed an inbound call from +971503000137'),(4,'missed','Missed an inbound call from +971503000411'),(5,'info','New campaign assigned: Spring offer - progressive')`),
  ]);
  return true;
}
