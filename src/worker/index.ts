import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { Env, hashPassword, verifyPassword, token, signJwt, normPhone, csvEscape, parseCsv, twilioSignatureOk, xmlEsc } from './util';
import { checkOutbound, pacing, uaeHour } from './compliance';
import { seedIfEmpty } from './seed';

type V = { user: any; scope: number[] };
const app = new Hono<{ Bindings: Env; Variables: V }>();
const iso = (s: string | null) => (s ? s.replace(' ', 'T') + 'Z' : s);
const isAdmin = (u: any) => u.role === 'super_admin' || u.role === 'admin';
const isMgr = (u: any) => isAdmin(u) || u.role === 'manager';
const ph = (n: number) => Array(n).fill('?').join(',');
const PUBLIC = new Set(['/api/health', '/api/auth/login', '/api/setup', '/api/twilio/voice']);

app.onError((e, c) => { console.error(e); return c.json({ error: e.message || 'Server error' }, 500); });

app.use('/api/*', async (c, next) => {
  if (PUBLIC.has(c.req.path)) return next();
  const sid = getCookie(c, 'sid');
  if (!sid) return c.json({ error: 'Not signed in' }, 401);
  const row = await c.env.DB.prepare(`SELECT u.id,u.org_id,u.team_id,u.name,u.email,u.role,u.status,u.presence,u.break_reason,u.extension,u.phone,u.timezone,u.avatar_color,u.ringtone,u.auto_answer,u.show_recordings,u.lang,u.created_at
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.logged_out_at IS NULL AND u.status = 'active'`).bind(sid).first<any>();
  if (!row) { deleteCookie(c, 'sid', { path: '/' }); return c.json({ error: 'Session expired' }, 401); }
  await c.env.DB.prepare(`UPDATE sessions SET last_seen = datetime('now') WHERE id = ? AND last_seen < datetime('now','-60 seconds')`).bind(sid).run();
  const org = await c.env.DB.prepare('SELECT id,type FROM orgs WHERE id = ?').bind(row.org_id).first<any>();
  let scope = [row.org_id];
  if (row.role === 'super_admin' && org?.type === 'agency') {
    const kids = await c.env.DB.prepare('SELECT id FROM orgs WHERE parent_id = ?').bind(row.org_id).all<any>();
    scope = [row.org_id, ...kids.results.map(k => k.id)];
  }
  c.set('user', { ...row, sid }); c.set('scope', scope);
  return next();
});

const guard = (check: (u: any) => boolean) => async (c: any, next: any) => check(c.get('user')) ? next() : c.json({ error: 'Not allowed for your role' }, 403);
const admin = guard(isAdmin); const mgr = guard(isMgr);
const homeOrg = async (c: any) => (await c.env.DB.prepare('SELECT * FROM orgs WHERE id = ?').bind(c.get('user').org_id).first()) as any;
const dataOrg = (c: any) => { const u = c.get('user'); const s = c.get('scope'); return s.includes(2) && u.role === 'super_admin' ? 2 : u.org_id; };

// ---------- public ----------
app.get('/api/health', c => c.json({ ok: true, time: new Date().toISOString(), uae: uaeHour(c.env.COMPLIANCE_TZ || 'Asia/Dubai').label }));
app.all('/api/setup', async c => c.json({ seeded: await seedIfEmpty(c.env) }));

app.post('/api/auth/login', async c => {
  const { email, password } = await c.req.json<any>();
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').bind((email || '').trim()).first<any>();
  if (!u || u.status !== 'active' || !(await verifyPassword(password || '', u.password_hash))) return c.json({ error: 'Wrong email or password' }, 401);
  const sid = token();
  await c.env.DB.prepare('INSERT INTO sessions (id,user_id,ua,ip) VALUES (?,?,?,?)').bind(sid, u.id, c.req.header('user-agent') || '', c.req.header('cf-connecting-ip') || '').run();
  await c.env.DB.prepare(`UPDATE users SET presence = 'available', last_heartbeat = datetime('now') WHERE id = ?`).bind(u.id).run();
  setCookie(c, 'sid', sid, { httpOnly: true, sameSite: 'Lax', path: '/', secure: new URL(c.req.url).protocol === 'https:', maxAge: 60 * 60 * 24 * 14 });
  return c.json({ ok: true });
});
app.post('/api/auth/logout', async c => {
  const u = c.get('user');
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE sessions SET logged_out_at = datetime('now') WHERE id = ?`).bind(u.sid),
    c.env.DB.prepare(`UPDATE users SET presence = 'offline' WHERE id = ?`).bind(u.id)]);
  deleteCookie(c, 'sid', { path: '/' }); return c.json({ ok: true });
});
app.get('/api/auth/me', async c => {
  const u = c.get('user'); const org = await homeOrg(c);
  const unread = await c.env.DB.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read = 0').bind(u.id).first<any>();
  const { sid, ...rest } = u;
  return c.json({ user: rest, org, unread: unread.c, twilio: !!(c.env.TWILIO_ACCOUNT_SID && c.env.TWILIO_API_KEY_SID && c.env.TWILIO_API_KEY_SECRET && c.env.TWILIO_TWIML_APP_SID && c.env.TWILIO_AUTH_TOKEN && c.env.TWILIO_CALLER_ID), livekit: !!(c.env.LIVEKIT_URL && c.env.LIVEKIT_API_KEY && c.env.LIVEKIT_API_SECRET), uae: uaeHour(c.env.COMPLIANCE_TZ || 'Asia/Dubai').label });
});
app.post('/api/auth/heartbeat', async c => {
  const u = c.get('user'); const b = await c.req.json<any>().catch(() => ({}));
  const presence = ['available', 'break', 'busy'].includes(b.presence) ? b.presence : u.presence === 'offline' ? 'available' : u.presence;
  await c.env.DB.prepare(`UPDATE users SET presence = ?, break_reason = ?, last_heartbeat = datetime('now') WHERE id = ?`).bind(presence, presence === 'break' ? b.break_reason || null : null, u.id).run();
  return c.json({ ok: true, presence });
});
app.get('/api/auth/sessions', async c => {
  const r = await c.env.DB.prepare('SELECT id,ua,ip,created_at,last_seen,logged_out_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').bind(c.get('user').id).all<any>();
  return c.json(r.results.map(s => ({ ...s, current: s.id === c.get('user').sid, id: s.id === c.get('user').sid ? 'current' : s.id.slice(0, 8), created_at: iso(s.created_at), last_seen: iso(s.last_seen), logged_out_at: iso(s.logged_out_at) })));
});
app.post('/api/auth/sessions/revoke-others', async c => {
  const u = c.get('user'); await c.env.DB.prepare(`UPDATE sessions SET logged_out_at = datetime('now') WHERE user_id = ? AND id != ? AND logged_out_at IS NULL`).bind(u.id, u.sid).run(); return c.json({ ok: true });
});
app.post('/api/auth/password', async c => {
  const u = c.get('user'); const { current, next } = await c.req.json<any>();
  const row = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(u.id).first<any>();
  if (!(await verifyPassword(current || '', row.password_hash))) return c.json({ error: 'Current password is wrong' }, 400);
  if (!next || next.length < 8) return c.json({ error: 'New password needs 8+ characters' }, 400);
  await c.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(next), u.id).run(); return c.json({ ok: true });
});

// ---------- profile / users / teams / orgs ----------
app.patch('/api/users/me', async c => {
  const u = c.get('user'); const b = await c.req.json<any>();
  const f: Record<string, any> = {};
  for (const k of ['name', 'phone', 'timezone', 'avatar_color', 'ringtone', 'lang']) if (k in b) f[k] = b[k];
  for (const k of ['auto_answer', 'show_recordings']) if (k in b) f[k] = b[k] ? 1 : 0;
  const keys = Object.keys(f); if (!keys.length) return c.json({ ok: true });
  await c.env.DB.prepare(`UPDATE users SET ${keys.map(k => k + ' = ?').join(',')} WHERE id = ?`).bind(...keys.map(k => f[k]), u.id).run(); return c.json({ ok: true });
});
app.get('/api/users', mgr, async c => {
  const s = c.get('scope');
  const r = await c.env.DB.prepare(`SELECT u.id,u.org_id,u.team_id,u.name,u.email,u.role,u.status,u.presence,u.break_reason,u.extension,u.last_heartbeat,t.name team FROM users u LEFT JOIN teams t ON t.id = u.team_id WHERE u.org_id IN (${ph(s.length)}) ORDER BY u.name`).bind(...s).all<any>();
  return c.json(r.results.map(x => ({ ...x, presence: x.last_heartbeat && Date.now() - Date.parse(iso(x.last_heartbeat)!) > 120000 ? 'offline' : x.presence })));
});
app.post('/api/users', admin, async c => {
  const b = await c.req.json<any>(); const me = c.get('user');
  if (!b.name || !b.email || !b.password) return c.json({ error: 'Name, email and password are required' }, 400);
  if (b.password.length < 8) return c.json({ error: 'Password needs 8+ characters' }, 400);
  const org = c.get('scope').includes(b.org_id) ? b.org_id : me.org_id;
  const role = ['admin', 'manager', 'agent'].includes(b.role) ? b.role : 'agent';
  const ext = String(27100 + Math.floor(Math.random() * 800));
  try {
    const r = await c.env.DB.prepare('INSERT INTO users (org_id,team_id,name,email,password_hash,role,extension) VALUES (?,?,?,?,?,?,?)').bind(org, b.team_id || null, b.name, b.email.trim(), await hashPassword(b.password), role, ext).run();
    return c.json({ id: r.meta.last_row_id });
  } catch { return c.json({ error: 'Email already exists' }, 409); }
});
app.patch('/api/users/:id', admin, async c => {
  const id = Number(c.req.param('id')); const b = await c.req.json<any>(); const s = c.get('scope');
  const tgt = await c.env.DB.prepare('SELECT org_id FROM users WHERE id = ?').bind(id).first<any>();
  if (!tgt || !s.includes(tgt.org_id)) return c.json({ error: 'Not found' }, 404);
  const f: Record<string, any> = {};
  for (const k of ['name', 'team_id', 'status']) if (k in b) f[k] = b[k];
  if (['admin', 'manager', 'agent'].includes(b.role)) f.role = b.role;
  const keys = Object.keys(f);
  if (keys.length) await c.env.DB.prepare(`UPDATE users SET ${keys.map(k => k + ' = ?').join(',')} WHERE id = ?`).bind(...keys.map(k => f[k]), id).run();
  if (b.password) await c.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(b.password), id).run();
  if (b.status === 'disabled') await c.env.DB.prepare(`UPDATE sessions SET logged_out_at = datetime('now') WHERE user_id = ? AND logged_out_at IS NULL`).bind(id).run();
  return c.json({ ok: true });
});
app.post('/api/users/:id/force-logout', admin, async c => {
  await c.env.DB.prepare(`UPDATE sessions SET logged_out_at = datetime('now') WHERE user_id = ? AND logged_out_at IS NULL`).bind(Number(c.req.param('id'))).run();
  await c.env.DB.prepare(`UPDATE users SET presence = 'offline' WHERE id = ?`).bind(Number(c.req.param('id'))).run(); return c.json({ ok: true });
});
app.get('/api/teams', async c => {
  const s = c.get('scope'); const r = await c.env.DB.prepare(`SELECT t.*, (SELECT COUNT(*) FROM users u WHERE u.team_id = t.id) members FROM teams t WHERE org_id IN (${ph(s.length)})`).bind(...s).all(); return c.json(r.results);
});
app.post('/api/teams', admin, async c => {
  const { name } = await c.req.json<any>(); if (!name) return c.json({ error: 'Name is required' }, 400);
  const r = await c.env.DB.prepare('INSERT INTO teams (org_id,name) VALUES (?,?)').bind(dataOrg(c), name).run(); return c.json({ id: r.meta.last_row_id });
});
app.delete('/api/teams/:id', admin, async c => {
  const id = Number(c.req.param('id')); await c.env.DB.batch([c.env.DB.prepare('UPDATE users SET team_id = NULL WHERE team_id = ?').bind(id), c.env.DB.prepare(`DELETE FROM teams WHERE id = ? AND org_id IN (${ph(c.get('scope').length)})`).bind(id, ...c.get('scope'))]); return c.json({ ok: true });
});
app.get('/api/orgs', admin, async c => {
  const s = c.get('scope'); const r = await c.env.DB.prepare(`SELECT o.*, (SELECT COUNT(*) FROM users u WHERE u.org_id = o.id) users FROM orgs o WHERE id IN (${ph(s.length)}) ORDER BY type, name`).bind(...s).all(); return c.json(r.results);
});
app.post('/api/orgs', guard(u => u.role === 'super_admin'), async c => {
  const { name } = await c.req.json<any>(); if (!name) return c.json({ error: 'Name is required' }, 400);
  const r = await c.env.DB.prepare(`INSERT INTO orgs (parent_id,type,name) VALUES (?, 'organization', ?)`).bind(c.get('user').org_id, name).run(); return c.json({ id: r.meta.last_row_id });
});
app.patch('/api/orgs/:id', admin, async c => {
  const id = Number(c.req.param('id')); if (!c.get('scope').includes(id)) return c.json({ error: 'Not found' }, 404);
  const b = await c.req.json<any>(); const f: Record<string, any> = {};
  if ('enforce_hours' in b) f.enforce_hours = b.enforce_hours ? 1 : 0; if ('record_calls' in b) f.record_calls = b.record_calls ? 1 : 0;
  if (c.get('user').role === 'super_admin' && ['pending', 'approved', 'rejected'].includes(b.kyc_status)) f.kyc_status = b.kyc_status;
  const keys = Object.keys(f); if (keys.length) await c.env.DB.prepare(`UPDATE orgs SET ${keys.map(k => k + ' = ?').join(',')} WHERE id = ?`).bind(...keys.map(k => f[k]), id).run(); return c.json({ ok: true });
});
app.get('/api/orgs/:id/documents', admin, async c => { const r = await c.env.DB.prepare('SELECT id,name,size,created_at FROM org_documents WHERE org_id = ? ORDER BY id DESC').bind(Number(c.req.param('id'))).all<any>(); return c.json(r.results.map(d => ({ ...d, created_at: iso(d.created_at) }))); });
app.post('/api/orgs/:id/documents', admin, async c => {
  const id = Number(c.req.param('id')); if (!c.get('scope').includes(id)) return c.json({ error: 'Not found' }, 404);
  const name = (c.req.query('name') || 'document').slice(0, 120); const buf = await c.req.arrayBuffer();
  if (buf.byteLength > 5_000_000) return c.json({ error: 'File is over 5 MB' }, 413);
  const key = `kyc/${id}/${Date.now()}-${name.replace(/[^\w.\-]/g, '_')}`; { if (!c.env.FILES) return c.json({ error: "File storage (R2) is not enabled yet" }, 503); await c.env.FILES.put(key, buf); }
  await c.env.DB.prepare('INSERT INTO org_documents (org_id,name,r2_key,size,uploaded_by) VALUES (?,?,?,?,?)').bind(id, name, key, buf.byteLength, c.get('user').id).run(); return c.json({ ok: true });
});
app.get('/api/documents/:id/file', admin, async c => {
  const d = await c.env.DB.prepare('SELECT * FROM org_documents WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
  if (!d || !c.get('scope').includes(d.org_id)) return c.json({ error: 'Not found' }, 404);
  if (!c.env.FILES) return c.json({ error: "File storage not enabled" }, 503); const o = await c.env.FILES.get(d.r2_key); if (!o) return c.json({ error: 'File missing' }, 404);
  return new Response(o.body, { headers: { 'content-disposition': `attachment; filename="${d.name}"`, 'content-type': 'application/octet-stream' } });
});

// ---------- config: numbers, dispositions, stages, sources, breaks ----------
app.get('/api/config', async c => {
  const o = dataOrg(c); const q = (t: string, extra = '') => c.env.DB.prepare(`SELECT * FROM ${t} WHERE org_id = ? ${extra}`).bind(o).all<any>();
  const [numbers, dispositions, stages, sources, breaks, teams, agents] = await Promise.all([q('virtual_numbers'), q('dispositions'), q('lead_stages', 'ORDER BY position'), q('lead_sources'), q('break_reasons'), q('teams'),
    c.env.DB.prepare(`SELECT id,name FROM users WHERE org_id = ? AND role = 'agent' AND status = 'active'`).bind(o).all<any>()]);
  return c.json({ numbers: numbers.results, dispositions: dispositions.results, stages: stages.results, sources: sources.results, breaks: breaks.results, teams: teams.results, agents: agents.results });
});
const KINDS: Record<string, string> = { dispositions: 'dispositions', stages: 'lead_stages', sources: 'lead_sources', breaks: 'break_reasons' };
app.post('/api/config/:kind', admin, async c => {
  const t = KINDS[c.req.param('kind')]; if (!t) return c.json({ error: 'Unknown list' }, 404);
  const { name } = await c.req.json<any>(); if (!name?.trim()) return c.json({ error: 'Name is required' }, 400);
  const extra = t === 'lead_stages' ? ', position' : ''; const val = t === 'lead_stages' ? ', (SELECT COALESCE(MAX(position),0)+1 FROM lead_stages WHERE org_id = ?)' : '';
  await c.env.DB.prepare(`INSERT INTO ${t} (org_id,name${extra}) VALUES (?,?${val})`).bind(...(t === 'lead_stages' ? [dataOrg(c), name.trim(), dataOrg(c)] : [dataOrg(c), name.trim()])).run(); return c.json({ ok: true });
});
app.delete('/api/config/:kind/:id', admin, async c => {
  const t = KINDS[c.req.param('kind')]; if (!t) return c.json({ error: 'Unknown list' }, 404);
  await c.env.DB.prepare(`DELETE FROM ${t} WHERE id = ? AND org_id = ?`).bind(Number(c.req.param('id')), dataOrg(c)).run(); return c.json({ ok: true });
});
app.post('/api/numbers', admin, async c => {
  const b = await c.req.json<any>(); const n = normPhone(b.number || '');
  if (!/^\+971\d{7,9}$/.test(n)) return c.json({ error: 'Enter a UAE number starting with +971' }, 400);
  await c.env.DB.prepare('INSERT INTO virtual_numbers (org_id,number,label,type,team_id,trade_licence_ref) VALUES (?,?,?,?,?,?)').bind(dataOrg(c), n, b.label || null, b.type || 'local', b.team_id || null, b.trade_licence_ref || null).run(); return c.json({ ok: true });
});
app.patch('/api/numbers/:id', admin, async c => {
  const b = await c.req.json<any>(); const f: Record<string, any> = {};
  for (const k of ['label', 'team_id', 'status', 'trade_licence_ref']) if (k in b) f[k] = b[k]; if ('compliance_blocked' in b) f.compliance_blocked = b.compliance_blocked ? 1 : 0;
  const keys = Object.keys(f); if (keys.length) await c.env.DB.prepare(`UPDATE virtual_numbers SET ${keys.map(k => k + ' = ?').join(',')} WHERE id = ? AND org_id = ?`).bind(...keys.map(k => f[k]), Number(c.req.param('id')), dataOrg(c)).run(); return c.json({ ok: true });
});
app.delete('/api/numbers/:id', admin, async c => { await c.env.DB.prepare('DELETE FROM virtual_numbers WHERE id = ? AND org_id = ?').bind(Number(c.req.param('id')), dataOrg(c)).run(); return c.json({ ok: true }); });

// ---------- leads ----------
app.get('/api/leads', async c => {
  const u = c.get('user'); const o = dataOrg(c); const q = c.req.query(); const page = Math.max(1, Number(q.page) || 1); const per = Math.min(100, Number(q.per) || 20);
  const w = ['l.org_id = ?']; const a: any[] = [o];
  if (u.role === 'agent') { w.push('l.owner_id = ?'); a.push(u.id); }
  if (q.stage) { w.push('l.stage_id = ?'); a.push(Number(q.stage)); }
  if (q.q) { w.push('(l.name LIKE ? OR l.phone LIKE ? OR l.company LIKE ?)'); a.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`); }
  const where = w.join(' AND ');
  const total = await c.env.DB.prepare(`SELECT COUNT(*) c FROM leads l WHERE ${where}`).bind(...a).first<any>();
  const r = await c.env.DB.prepare(`SELECT l.*, s.name stage, so.name source, u.name owner FROM leads l LEFT JOIN lead_stages s ON s.id = l.stage_id LEFT JOIN lead_sources so ON so.id = l.source_id LEFT JOIN users u ON u.id = l.owner_id WHERE ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?`).bind(...a, per, (page - 1) * per).all<any>();
  return c.json({ rows: r.results.map(x => ({ ...x, created_at: iso(x.created_at) })), total: total.c });
});
app.post('/api/leads', async c => {
  const u = c.get('user'); const b = await c.req.json<any>(); const p = normPhone(b.phone || '');
  if (!b.name?.trim() || !/^\+\d{8,15}$/.test(p)) return c.json({ error: 'Name and a valid phone are required' }, 400);
  const r = await c.env.DB.prepare('INSERT INTO leads (org_id,name,phone,email,company,stage_id,source_id,owner_id) VALUES (?,?,?,?,?,?,?,?)').bind(dataOrg(c), b.name.trim(), p, b.email || null, b.company || null, b.stage_id || null, b.source_id || null, b.owner_id || (u.role === 'agent' ? u.id : null)).run();
  return c.json({ id: r.meta.last_row_id });
});
app.patch('/api/leads/:id', async c => {
  const b = await c.req.json<any>(); const f: Record<string, any> = {};
  for (const k of ['name', 'email', 'company', 'stage_id', 'source_id', 'owner_id']) if (k in b) f[k] = b[k]; if (b.phone) f.phone = normPhone(b.phone);
  const keys = Object.keys(f); if (keys.length) await c.env.DB.prepare(`UPDATE leads SET ${keys.map(k => k + ' = ?').join(',')} WHERE id = ? AND org_id = ?`).bind(...keys.map(k => f[k]), Number(c.req.param('id')), dataOrg(c)).run(); return c.json({ ok: true });
});
app.delete('/api/leads/:id', mgr, async c => { await c.env.DB.prepare('DELETE FROM leads WHERE id = ? AND org_id = ?').bind(Number(c.req.param('id')), dataOrg(c)).run(); return c.json({ ok: true }); });
app.post('/api/leads/import', mgr, async c => {
  const text = await c.req.text(); const rows = parseCsv(text); if (rows.length < 2) return c.json({ error: 'CSV needs a header row and at least one row' }, 400);
  const head = rows[0].map(h => h.trim().toLowerCase()); const ix = (n: string) => head.indexOf(n);
  if (ix('name') < 0 || ix('phone') < 0) return c.json({ error: 'CSV needs "name" and "phone" columns' }, 400);
  const st: any[] = []; let bad = 0; const seen = new Set<string>();
  for (const r of rows.slice(1, 1001)) {
    const p = normPhone(r[ix('phone')] || ''); if (!r[ix('name')]?.trim() || !/^\+\d{8,15}$/.test(p) || seen.has(p)) { bad++; continue; } seen.add(p);
    st.push(c.env.DB.prepare('INSERT INTO leads (org_id,name,phone,email,company) VALUES (?,?,?,?,?)').bind(dataOrg(c), r[ix('name')].trim(), p, ix('email') >= 0 ? r[ix('email')] || null : null, ix('company') >= 0 ? r[ix('company')] || null : null));
  }
  if (st.length) await c.env.DB.batch(st); return c.json({ imported: st.length, skipped: bad });
});
app.get('/api/leads/:id/notes', async c => { const r = await c.env.DB.prepare('SELECT n.*, u.name author FROM lead_notes n JOIN users u ON u.id = n.user_id WHERE lead_id = ? ORDER BY n.id DESC').bind(Number(c.req.param('id'))).all<any>(); return c.json(r.results.map(n => ({ ...n, created_at: iso(n.created_at) }))); });
app.post('/api/leads/:id/notes', async c => { const { body } = await c.req.json<any>(); if (!body?.trim()) return c.json({ error: 'Note is empty' }, 400); await c.env.DB.prepare('INSERT INTO lead_notes (lead_id,user_id,body) VALUES (?,?,?)').bind(Number(c.req.param('id')), c.get('user').id, body.trim()).run(); return c.json({ ok: true }); });

// ---------- campaigns ----------
app.get('/api/campaigns', async c => {
  const u = c.get('user'); const o = dataOrg(c);
  const mine = u.role === 'agent' || c.req.query('mine') === '1';
  const r = await c.env.DB.prepare(`SELECT c.*, vn.number number,
      (SELECT COUNT(*) FROM campaign_contacts x WHERE x.campaign_id = c.id) total,
      (SELECT COUNT(*) FROM campaign_contacts x WHERE x.campaign_id = c.id AND x.status = 'pending') pending,
      (SELECT COUNT(*) FROM campaign_agents a WHERE a.campaign_id = c.id) agents
    FROM campaigns c LEFT JOIN virtual_numbers vn ON vn.id = c.number_id WHERE c.org_id = ? ${mine ? `AND c.status = 'running' AND c.id IN (SELECT campaign_id FROM campaign_agents WHERE user_id = ${u.id})` : ''} ORDER BY c.id DESC`).bind(o).all(); return c.json(r.results);
});
app.post('/api/campaigns', mgr, async c => {
  const b = await c.req.json<any>(); if (!b.name?.trim()) return c.json({ error: 'Name is required' }, 400);
  const type = ['manual', 'progressive', 'predictive'].includes(b.type) ? b.type : 'manual';
  const r = await c.env.DB.prepare('INSERT INTO campaigns (org_id,name,type,number_id,created_by) VALUES (?,?,?,?,?)').bind(dataOrg(c), b.name.trim(), type, b.number_id || null, c.get('user').id).run(); const id = r.meta.last_row_id;
  const ag: number[] = Array.isArray(b.agents) ? b.agents : []; if (ag.length) await c.env.DB.batch(ag.map(a => c.env.DB.prepare('INSERT OR IGNORE INTO campaign_agents (campaign_id,user_id) VALUES (?,?)').bind(id, a)));
  return c.json({ id });
});
app.get('/api/campaigns/:id', async c => {
  const id = Number(c.req.param('id'));
  const camp = await c.env.DB.prepare('SELECT * FROM campaigns WHERE id = ? AND org_id = ?').bind(id, dataOrg(c)).first<any>(); if (!camp) return c.json({ error: 'Not found' }, 404);
  const [contacts, agents] = await Promise.all([c.env.DB.prepare('SELECT * FROM campaign_contacts WHERE campaign_id = ? ORDER BY id LIMIT 500').bind(id).all(), c.env.DB.prepare('SELECT u.id,u.name FROM campaign_agents a JOIN users u ON u.id = a.user_id WHERE a.campaign_id = ?').bind(id).all()]);
  return c.json({ campaign: camp, contacts: contacts.results, agents: agents.results });
});
app.patch('/api/campaigns/:id', mgr, async c => {
  const b = await c.req.json<any>(); const id = Number(c.req.param('id'));
  if (['draft', 'running', 'paused', 'completed'].includes(b.status)) await c.env.DB.prepare('UPDATE campaigns SET status = ? WHERE id = ? AND org_id = ?').bind(b.status, id, dataOrg(c)).run();
  if (Array.isArray(b.agents)) await c.env.DB.batch([c.env.DB.prepare('DELETE FROM campaign_agents WHERE campaign_id = ?').bind(id), ...b.agents.map((a: number) => c.env.DB.prepare('INSERT OR IGNORE INTO campaign_agents (campaign_id,user_id) VALUES (?,?)').bind(id, a))]);
  return c.json({ ok: true });
});
app.post('/api/campaigns/:id/contacts', mgr, async c => {
  const id = Number(c.req.param('id')); const ct = c.req.header('content-type') || ''; let list: { name: string; phone: string }[] = [];
  if (ct.includes('json')) { const b = await c.req.json<any>(); if (b.from_leads) { const r = await c.env.DB.prepare('SELECT name,phone FROM leads WHERE org_id = ? LIMIT 500').bind(dataOrg(c)).all<any>(); list = r.results; } else list = b.contacts || []; }
  else { const rows = parseCsv(await c.req.text()); const h = rows[0]?.map(x => x.trim().toLowerCase()) || []; const ni = h.indexOf('name'), pi = h.indexOf('phone'); if (pi < 0) return c.json({ error: 'CSV needs a "phone" column' }, 400); list = rows.slice(1).map(r => ({ name: ni >= 0 ? r[ni] : '', phone: r[pi] })); }
  const seen = new Set<string>(); const st: any[] = []; let skipped = 0;
  for (const x of list.slice(0, 1000)) { const p = normPhone(x.phone || ''); if (!/^\+\d{8,15}$/.test(p) || seen.has(p)) { skipped++; continue; } seen.add(p); st.push(c.env.DB.prepare('INSERT INTO campaign_contacts (campaign_id,name,phone) VALUES (?,?,?)').bind(id, x.name || '', p)); }
  if (st.length) await c.env.DB.batch(st); return c.json({ added: st.length, skipped });
});
// next contact for an agent (progressive / manual): skips numbers that fail compliance and marks them
app.post('/api/campaigns/:id/next', async c => {
  const id = Number(c.req.param('id')); const u = c.get('user'); const org = await homeOrg(c);
  const camp = await c.env.DB.prepare(`SELECT * FROM campaigns WHERE id = ? AND status = 'running' AND org_id = ?`).bind(id, dataOrg(c)).first<any>(); if (!camp) return c.json({ error: 'Campaign is not running' }, 404);
  const assigned = await c.env.DB.prepare('SELECT 1 x FROM campaign_agents WHERE campaign_id = ? AND user_id = ?').bind(id, u.id).first(); if (!assigned && u.role === 'agent') return c.json({ error: 'You are not on this campaign' }, 403);
  for (let i = 0; i < 25; i++) {
    const n = await c.env.DB.prepare(`SELECT * FROM campaign_contacts WHERE campaign_id = ? AND status = 'pending' ORDER BY id LIMIT 1`).bind(id).first<any>();
    if (!n) return c.json({ contact: null, done: true });
    const v = await checkOutbound(c.env, { id: dataOrg(c), enforce_hours: org.enforce_hours }, n.phone, true);
    if (v.ok) return c.json({ contact: n, mode: camp.type });
    if (v.code === 'HOURS') return c.json({ contact: null, blocked: v.reason });
    await c.env.DB.prepare(`UPDATE campaign_contacts SET status = ? WHERE id = ?`).bind(v.code === 'DNCR' || v.code === 'BLOCKED' ? 'dnc' : 'skipped', n.id).run();
  }
  return c.json({ contact: null });
});
app.get('/api/campaigns/:id/pacing', mgr, async c => {
  const id = Number(c.req.param('id'));
  const h = await c.env.DB.prepare(`SELECT COUNT(*) total, SUM(status = 'completed') ans FROM calls WHERE campaign_id = ? AND direction = 'outbound'`).bind(id).first<any>();
  const free = await c.env.DB.prepare(`SELECT COUNT(*) c FROM campaign_agents a JOIN users u ON u.id = a.user_id WHERE a.campaign_id = ? AND u.presence = 'available'`).bind(id).first<any>();
  const ar = h.total ? (h.ans || 0) / h.total : 0.35; return c.json({ answerRate: Number(ar.toFixed(2)), agentsFree: free.c, ...pacing(ar, 0.02, free.c) });
});

// ---------- calls ----------
const callFilters = (c: any) => {
  const u = c.get('user'); const s = c.get('scope'); const q = c.req.query(); const w: string[] = [`c.org_id IN (${ph(s.length)})`]; const a: any[] = [...s];
  if (u.role === 'agent') { w.push('c.user_id = ?'); a.push(u.id); }
  if (q.direction === 'inbound' || q.direction === 'outbound') { w.push('c.direction = ?'); a.push(q.direction); }
  if (['manual', 'progressive', 'predictive'].includes(q.type)) { w.push('c.call_type = ?'); a.push(q.type); }
  if (q.status && q.status !== 'all') { w.push('c.status = ?'); a.push(q.status); }
  if (q.disposition && q.disposition !== 'all') { w.push('c.disposition = ?'); a.push(q.disposition); }
  if (q.from) { w.push('c.started_at >= ?'); a.push(q.from.replace('T', ' ').slice(0, 19)); } if (q.to) { w.push('c.started_at < ?'); a.push(q.to.replace('T', ' ').slice(0, 19)); }
  if (q.q) { w.push('(c.party LIKE ? OR c.contact_name LIKE ?)'); a.push(`%${q.q}%`, `%${q.q}%`); }
  return { where: w.join(' AND '), a };
};
const callSelect = `SELECT c.*, u.name user_name FROM calls c LEFT JOIN users u ON u.id = c.user_id`;
app.get('/api/calls', async c => {
  const q = c.req.query(); const page = Math.max(1, Number(q.page) || 1); const per = [10, 20, 50].includes(Number(q.per)) ? Number(q.per) : 20; const { where, a } = callFilters(c);
  const [rows, sum] = await Promise.all([
    c.env.DB.prepare(`${callSelect} WHERE ${where} ORDER BY c.started_at DESC, c.id DESC LIMIT ? OFFSET ?`).bind(...a, per, (page - 1) * per).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) total, SUM(status='completed') completed, SUM(status='missed') missed, SUM(call_type='progressive') progressive, SUM(call_type='predictive') predictive, SUM(talk_seconds) talk FROM calls c WHERE ${where}`).bind(...a).first<any>()]);
  return c.json({ rows: rows.results.map(r => ({ ...r, started_at: iso(r.started_at), ended_at: iso(r.ended_at) })), summary: sum });
});
app.get('/api/calls/export', async c => {
  const { where, a } = callFilters(c); const r = await c.env.DB.prepare(`${callSelect} WHERE ${where} ORDER BY c.started_at DESC LIMIT 5000`).bind(...a).all<any>();
  const head = ['id', 'date_utc', 'agent', 'contact', 'number', 'direction', 'type', 'virtual_number', 'status', 'disposition', 'talk_seconds', 'disconnected_by', 'hangup_cause', 'block_reason'];
  const lines = [head.join(','), ...r.results.map(x => [x.id, x.started_at, x.user_name, x.contact_name, x.party, x.direction, x.call_type, x.virtual_number, x.status, x.disposition, x.talk_seconds, x.disconnected_by, x.hangup_cause, x.block_reason].map(csvEscape).join(','))];
  return new Response(lines.join('\n'), { headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="calls.csv"' } });
});
app.get('/api/calls/:id', async c => {
  const { where, a } = callFilters(c); const r = await c.env.DB.prepare(`${callSelect} WHERE ${where} AND c.id = ?`).bind(...a, Number(c.req.param('id'))).first<any>();
  return r ? c.json({ ...r, started_at: iso(r.started_at), ended_at: iso(r.ended_at) }) : c.json({ error: 'Not found' }, 404);
});
app.post('/api/compliance/check', async c => { const { phone } = await c.req.json<any>(); const o = await homeOrg(c); return c.json(await checkOutbound(c.env, { id: dataOrg(c), enforce_hours: o.enforce_hours }, phone || '', true)); });
app.post('/api/calls/dial', async c => {
  const u = c.get('user'); const org = await homeOrg(c); const b = await c.req.json<any>(); const to = normPhone(b.to || '');
  const num = b.number_id ? await c.env.DB.prepare('SELECT * FROM virtual_numbers WHERE id = ? AND org_id = ?').bind(Number(b.number_id), dataOrg(c)).first<any>() : await c.env.DB.prepare(`SELECT * FROM virtual_numbers WHERE org_id = ? AND status = 'active' ORDER BY id LIMIT 1`).bind(dataOrg(c)).first<any>();
  const type = ['manual', 'progressive', 'predictive'].includes(b.call_type) ? b.call_type : 'manual';
  const lead = b.lead_id ? await c.env.DB.prepare('SELECT name FROM leads WHERE id = ?').bind(Number(b.lead_id)).first<any>() : null;
  const cname = b.contact_name || lead?.name || null;
  let v = num ? (num.compliance_blocked ? { ok: false, code: 'NUMBER', reason: 'This number is blocked for compliance' } : await checkOutbound(c.env, { id: dataOrg(c), enforce_hours: org.enforce_hours }, to, true)) : { ok: false, code: 'NONUM', reason: 'No active virtual number' };
  if (!v.ok) {
    const r = await c.env.DB.prepare(`INSERT INTO calls (org_id,user_id,contact_name,party,direction,call_type,virtual_number,status,block_reason,hangup_cause,campaign_id,lead_id,ended_at) VALUES (?,?,?,?,?,?,?,'blocked',?,?,?,?,datetime('now'))`)
      .bind(dataOrg(c), u.id, cname, to || b.to || '', 'outbound', type, num?.number || null, v.reason, v.code, b.campaign_id || null, b.lead_id || null).run();
    if (b.campaign_contact_id && (v.code === 'DNCR' || v.code === 'BLOCKED')) await c.env.DB.prepare(`UPDATE campaign_contacts SET status = 'dnc' WHERE id = ?`).bind(Number(b.campaign_contact_id)).run();
    return c.json({ ok: false, reason: v.reason, code: v.code, id: r.meta.last_row_id }, 200);
  }
  const r = await c.env.DB.prepare(`INSERT INTO calls (org_id,user_id,contact_name,party,direction,call_type,virtual_number,status,recording_notice,campaign_id,lead_id,campaign_contact_id) VALUES (?,?,?,?,?,?,?,'in_progress',?,?,?,?)`)
    .bind(dataOrg(c), u.id, cname, to, 'outbound', type, num.number, org.record_calls, b.campaign_id || null, b.lead_id || null, b.campaign_contact_id || null).run();
  if (b.campaign_contact_id) await c.env.DB.prepare(`UPDATE campaign_contacts SET attempts = attempts + 1, last_called_at = datetime('now'), status = 'called' WHERE id = ?`).bind(Number(b.campaign_contact_id)).run();
  await c.env.DB.prepare(`UPDATE users SET presence = 'busy' WHERE id = ?`).bind(u.id).run();
  return c.json({ ok: true, id: r.meta.last_row_id, from: num.number, notice: org.record_calls ? 'This call is recorded. Say so at the start of the call.' : null });
});
app.post('/api/calls/:id/end', async c => {
  const u = c.get('user'); const id = Number(c.req.param('id')); const b = await c.req.json<any>();
  const call = await c.env.DB.prepare('SELECT * FROM calls WHERE id = ? AND user_id = ?').bind(id, u.id).first<any>(); if (!call) return c.json({ error: 'Not found' }, 404);
  const status = ['completed', 'missed', 'voicemail', 'failed'].includes(b.status) ? b.status : 'completed'; const talk = status === 'completed' ? Math.max(0, Math.min(14400, Number(b.talk_seconds) || 0)) : 0;
  const cause = status === 'completed' ? '16 Normal clearing' : status === 'failed' ? '38 Network out of order' : status === 'voicemail' ? '16 Normal clearing' : '19 No answer';
  await c.env.DB.prepare(`UPDATE calls SET status = ?, talk_seconds = ?, disposition = ?, notes = ?, disconnected_by = ?, hangup_cause = ?, ended_at = datetime('now') WHERE id = ?`).bind(status, talk, b.disposition || null, b.notes || null, b.disconnected_by || null, cause, id).run();
  await c.env.DB.prepare(`UPDATE users SET presence = 'available' WHERE id = ? AND presence = 'busy'`).bind(u.id).run();
  if (b.disposition === 'Do not call') await c.env.DB.prepare(`INSERT INTO blocked_numbers (org_id,phone,reason,source) VALUES (?,?,?,'internal')`).bind(call.org_id, call.party, 'Customer asked to stop (agent disposition)').run();
  if (call.campaign_contact_id) await c.env.DB.prepare(`UPDATE campaign_contacts SET status = ? WHERE id = ?`).bind(b.disposition === 'Do not call' ? 'dnc' : 'done', call.campaign_contact_id).run();
  return c.json({ ok: true });
});
app.post('/api/calls/simulate-inbound', async c => {
  const u = c.get('user'); const b = await c.req.json<any>().catch(() => ({})); const from = normPhone(b.from || '+971503000137');
  const num = await c.env.DB.prepare(`SELECT number FROM virtual_numbers WHERE org_id = ? ORDER BY id LIMIT 1`).bind(dataOrg(c)).first<any>();
  const missed = !!b.missed; const lead = await c.env.DB.prepare('SELECT name FROM leads WHERE phone = ? LIMIT 1').bind(from).first<any>();
  const r = await c.env.DB.prepare(`INSERT INTO calls (org_id,user_id,contact_name,party,direction,call_type,virtual_number,status,hangup_cause,ended_at) VALUES (?,?,?,?,'inbound','inbound',?,?,?, ${missed ? "datetime('now')" : 'NULL'})`)
    .bind(dataOrg(c), u.id, lead?.name || null, from, num?.number || null, missed ? 'missed' : 'in_progress', missed ? '19 No answer' : null).run();
  if (missed) await c.env.DB.prepare(`INSERT INTO notifications (user_id,kind,body) VALUES (?,?,?)`).bind(u.id, 'missed', `Missed an inbound call from ${from}`).run();
  return c.json({ id: r.meta.last_row_id, from, name: lead?.name || null });
});
app.put('/api/calls/:id/recording', async c => {
  const id = Number(c.req.param('id')); const call = await c.env.DB.prepare('SELECT org_id FROM calls WHERE id = ? AND user_id = ?').bind(id, c.get('user').id).first<any>(); if (!call) return c.json({ error: 'Not found' }, 404);
  const buf = await c.req.arrayBuffer(); if (buf.byteLength > 20_000_000) return c.json({ error: 'Recording too large' }, 413);
  const key = `recordings/${call.org_id}/${id}.webm`; if (!c.env.FILES) return c.json({ error: "Recording storage not enabled" }, 503); await c.env.FILES.put(key, buf, { httpMetadata: { contentType: c.req.header('content-type') || 'audio/webm' } });
  await c.env.DB.prepare('UPDATE calls SET recording_key = ? WHERE id = ?').bind(key, id).run(); return c.json({ ok: true });
});
app.get('/api/calls/:id/recording', async c => {
  const { where, a } = callFilters(c); const r = await c.env.DB.prepare(`SELECT c.recording_key FROM calls c WHERE ${where} AND c.id = ?`).bind(...a, Number(c.req.param('id'))).first<any>();
  if (!r?.recording_key) return c.json({ error: 'No recording' }, 404); if (!c.env.FILES) return c.json({ error: "No recording" }, 404); const o = await c.env.FILES.get(r.recording_key); if (!o) return c.json({ error: 'No recording' }, 404);
  return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType || 'audio/webm' } });
});

// ---------- blocked numbers / DNCR ----------
app.get('/api/blocked', async c => {
  const r = await c.env.DB.prepare(`SELECT * FROM blocked_numbers WHERE org_id = ? OR source = 'dncr' ORDER BY id DESC LIMIT 500`).bind(dataOrg(c)).all<any>(); return c.json(r.results.map(x => ({ ...x, created_at: iso(x.created_at) })));
});
app.post('/api/blocked', mgr, async c => {
  const b = await c.req.json<any>(); const p = normPhone(b.phone || ''); if (!/^\+\d{8,15}$/.test(p)) return c.json({ error: 'Enter a valid number' }, 400);
  const dup = await c.env.DB.prepare('SELECT 1 x FROM blocked_numbers WHERE phone = ? AND org_id = ?').bind(p, dataOrg(c)).first(); if (dup) return c.json({ error: 'Already blocked' }, 409);
  await c.env.DB.prepare(`INSERT INTO blocked_numbers (org_id,phone,reason,source) VALUES (?,?,?,'internal')`).bind(dataOrg(c), p, b.reason || null).run(); return c.json({ ok: true });
});
app.post('/api/blocked/dncr-upload', admin, async c => {
  const rows = parseCsv(await c.req.text()); const st: any[] = []; const seen = new Set<string>();
  for (const r of rows.slice(0, 5000)) { const p = normPhone(r[0] || ''); if (/^\+\d{8,15}$/.test(p) && !seen.has(p)) { seen.add(p); st.push(c.env.DB.prepare(`INSERT INTO blocked_numbers (org_id,phone,reason,source) VALUES (0,?,?,'dncr')`).bind(p, 'Do Not Call Registry list')); } }
  if (st.length) await c.env.DB.batch(st); return c.json({ added: st.length });
});
app.delete('/api/blocked/:id', mgr, async c => { await c.env.DB.prepare(`DELETE FROM blocked_numbers WHERE id = ? AND org_id = ? AND source = 'internal'`).bind(Number(c.req.param('id')), dataOrg(c)).run(); return c.json({ ok: true }); });

// ---------- tasks / notifications ----------
app.get('/api/tasks', async c => {
  const u = c.get('user'); const q = c.req.query(); const w = ['org_id = ?']; const a: any[] = [dataOrg(c)]; if (u.role === 'agent' || q.mine === '1') { w.push('user_id = ?'); a.push(u.id); }
  if (q.from) { w.push('due_at >= ?'); a.push(q.from.replace('T', ' ').slice(0, 19)); } if (q.to) { w.push('due_at < ?'); a.push(q.to.replace('T', ' ').slice(0, 19)); }
  const r = await c.env.DB.prepare(`SELECT * FROM tasks WHERE ${w.join(' AND ')} ORDER BY due_at LIMIT 500`).bind(...a).all<any>(); return c.json(r.results.map(t => ({ ...t, due_at: iso(t.due_at) })));
});
app.post('/api/tasks', async c => {
  const b = await c.req.json<any>(); if (!b.title?.trim() || !b.due_at || isNaN(Date.parse(b.due_at))) return c.json({ error: 'Title and a valid date are required' }, 400);
  const type = ['call', 'email', 'meeting', 'reminder', 'follow_up'].includes(b.type) ? b.type : 'call';
  const r = await c.env.DB.prepare('INSERT INTO tasks (org_id,user_id,title,type,due_at,lead_id) VALUES (?,?,?,?,?,?)').bind(dataOrg(c), c.get('user').id, b.title.trim(), type, new Date(b.due_at).toISOString().slice(0, 19).replace('T', ' '), b.lead_id || null).run(); return c.json({ id: r.meta.last_row_id });
});
app.patch('/api/tasks/:id', async c => { const b = await c.req.json<any>(); await c.env.DB.prepare('UPDATE tasks SET done = ? WHERE id = ? AND user_id = ?').bind(b.done ? 1 : 0, Number(c.req.param('id')), c.get('user').id).run(); return c.json({ ok: true }); });
app.delete('/api/tasks/:id', async c => { await c.env.DB.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').bind(Number(c.req.param('id')), c.get('user').id).run(); return c.json({ ok: true }); });
app.get('/api/notifications', async c => { const r = await c.env.DB.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30').bind(c.get('user').id).all<any>(); return c.json(r.results.map(n => ({ ...n, created_at: iso(n.created_at) }))); });
app.post('/api/notifications/read-all', async c => { await c.env.DB.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').bind(c.get('user').id).run(); return c.json({ ok: true }); });

// ---------- stats ----------
app.get('/api/stats', async c => {
  const u = c.get('user'); const s = c.get('scope'); const q = c.req.query(); const range = ['today', 'week', 'month'].includes(q.range) ? q.range : 'today';
  const tzo = Number.isFinite(Number(q.tzo)) ? Number(q.tzo) : 240; const DAY = 86400000; const now = Date.now();
  const midnight = Math.floor((now + tzo * 60000) / DAY) * DAY - tzo * 60000; const days = range === 'today' ? 1 : range === 'week' ? 7 : 30;
  const start = midnight - (days - 1) * DAY; const prevStart = start - days * DAY; const f = (t: number) => new Date(t).toISOString().slice(0, 19).replace('T', ' ');
  const base = `org_id IN (${ph(s.length)})${u.role === 'agent' ? ` AND user_id = ${u.id}` : ''}`;
  const r = await c.env.DB.prepare(`SELECT status, direction, call_type, talk_seconds, started_at, disposition FROM calls WHERE ${base} AND started_at >= ? AND status != 'in_progress'`).bind(...s, f(prevStart)).all<any>();
  const cur = r.results.filter(x => Date.parse(iso(x.started_at)!) >= start); const prev = r.results.filter(x => Date.parse(iso(x.started_at)!) < start);
  const agg = (a: any[]) => { const done = a.filter(x => x.status === 'completed'); return { total: a.length, connected: done.length, avgTalk: done.length ? Math.round(done.reduce((t, x) => t + x.talk_seconds, 0) / done.length) : 0, inbound: a.filter(x => x.direction === 'inbound').length, outbound: a.filter(x => x.direction === 'outbound').length, progressive: a.filter(x => x.call_type === 'progressive').length, predictive: a.filter(x => x.call_type === 'predictive').length, blocked: a.filter(x => x.status === 'blocked').length }; };
  const buckets: { label: string; inbound: number; outbound: number }[] = [];
  if (range === 'today') for (let h = 0; h < 24; h++) buckets.push({ label: String(h), inbound: 0, outbound: 0 });
  else for (let d = 0; d < days; d++) buckets.push({ label: new Date(start + d * DAY + tzo * 60000).toISOString().slice(5, 10), inbound: 0, outbound: 0 });
  for (const x of cur) { const t = Date.parse(iso(x.started_at)!); const i = range === 'today' ? Math.floor(((t - start) % DAY) / 3600000) : Math.floor((t - start) / DAY); if (buckets[i]) buckets[i][x.direction === 'inbound' ? 'inbound' : 'outbound']++; }
  let teams: any[] = [];
  if (isMgr(u)) {
    const tr = await c.env.DB.prepare(`SELECT t.name team, c.status, c.talk_seconds, c.disposition FROM calls c JOIN users us ON us.id = c.user_id JOIN teams t ON t.id = us.team_id WHERE c.org_id IN (${ph(s.length)}) AND c.started_at >= ? AND c.status != 'in_progress'`).bind(...s, f(start)).all<any>();
    const g: Record<string, any[]> = {}; for (const x of tr.results) (g[x.team] ||= []).push(x);
    teams = Object.entries(g).map(([team, a]) => { const done = a.filter(x => x.status === 'completed'); const rate = a.length ? done.length / a.length : 0; const avg = done.length ? done.reduce((t, x) => t + x.talk_seconds, 0) / done.length : 0; const conv = done.filter(x => ['Sale closed', 'Interested'].includes(x.disposition)).length;
      return { team, calls: a.length, connected: done.length, connectRate: Math.round(rate * 100), avgTalk: Math.round(avg), conversions: conv, score: Math.round(rate * 50 + Math.min(1, avg / 180) * 30 + (done.length ? conv / done.length : 0) * 20) }; });
  }
  return c.json({ range, current: agg(cur), previous: agg(prev), buckets, teams });
});

// ---------- LiveKit ----------
app.post('/api/livekit/token', async c => {
  const e = c.env; if (!e.LIVEKIT_URL || !e.LIVEKIT_API_KEY || !e.LIVEKIT_API_SECRET) return c.json({ enabled: false });
  const u = c.get('user'); const { room } = await c.req.json<any>(); const r = String(room || '').replace(/[^\w\-:]/g, '').slice(0, 60); if (!r) return c.json({ error: 'Room is required' }, 400);
  const now = Math.floor(Date.now() / 1000);
  const jwt = await signJwt({ iss: e.LIVEKIT_API_KEY, sub: `u${u.id}`, name: u.name, nbf: now - 10, exp: now + 3600, video: { room: `org${u.org_id}-${r}`, roomJoin: true, canPublish: true, canSubscribe: true } }, e.LIVEKIT_API_SECRET);
  return c.json({ enabled: true, url: e.LIVEKIT_URL, token: jwt });
});

app.notFound(c => c.req.path.startsWith('/api/') ? c.json({ error: 'Not found' }, 404) : c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.text('Not found', 404));
export default app;

// ---------- Twilio Voice (real PSTN calls from the browser) ----------
app.post('/api/twilio/token', async c => {
  const e = c.env; if (!(e.TWILIO_ACCOUNT_SID && e.TWILIO_API_KEY_SID && e.TWILIO_API_KEY_SECRET && e.TWILIO_TWIML_APP_SID)) return c.json({ enabled: false });
  const u = c.get('user'); const now = Math.floor(Date.now() / 1000);
  const jwt = await signJwt({ jti: `${e.TWILIO_API_KEY_SID}-${now}`, iss: e.TWILIO_API_KEY_SID, sub: e.TWILIO_ACCOUNT_SID, iat: now, exp: now + 3600, grants: { identity: `u${u.id}`, voice: { outgoing: { application_sid: e.TWILIO_TWIML_APP_SID } } } }, e.TWILIO_API_KEY_SECRET, { cty: 'twilio-fpa;v=1' });
  return c.json({ enabled: true, token: jwt });
});
// Twilio calls this when the browser starts a call. Validated with Twilio's signature, then dials the number.
app.post('/api/twilio/voice', async c => {
  const e = c.env; const form = await c.req.parseBody(); const params: Record<string, string> = {}; for (const [k, v] of Object.entries(form)) params[k] = String(v);
  if (!e.TWILIO_AUTH_TOKEN || !(await twilioSignatureOk(e.TWILIO_AUTH_TOKEN, c.req.url, params, c.req.header('x-twilio-signature')))) return c.text('Forbidden', 403);
  const to = normPhone(params.To || ''); const say = (m: string) => c.body(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>${xmlEsc(m)}</Say><Hangup/></Response>`, 200, { 'content-type': 'text/xml' });
  if (!/^\+\d{8,15}$/.test(to)) return say('Invalid number.');
  if (!e.TWILIO_CALLER_ID) return say('Caller ID is not configured.');
  return c.body(`<?xml version="1.0" encoding="UTF-8"?><Response><Dial callerId="${xmlEsc(e.TWILIO_CALLER_ID)}" answerOnBridge="true" timeout="40"><Number>${xmlEsc(to)}</Number></Dial></Response>`, 200, { 'content-type': 'text/xml' });
});
