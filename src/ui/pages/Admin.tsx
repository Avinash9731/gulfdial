import React, { useRef, useState } from 'react';
import { api, fmtDate } from '../api';
import { useApp } from '../ctx';
import { t } from '../i18n';
import { Avatar, Empty, Modal, useLoad } from '../ui';

export function Numbers() {
  const { toast } = useApp(); const cfg = useLoad(() => api('/config'), []); const [add, setAdd] = useState(false); const [f, setF] = useState({ number: '+971', label: '', type: 'local', trade_licence_ref: '' }); const [err, setErr] = useState('');
  const save = async (e: React.FormEvent) => { e.preventDefault(); try { await api('/numbers', { body: f }); setAdd(false); setF({ number: '+971', label: '', type: 'local', trade_licence_ref: '' }); toast('Number added'); cfg.reload(); } catch (x: any) { setErr(x.message); } };
  const upd = async (id: number, body: any) => { await api('/numbers/' + id, { method: 'PATCH', body }); cfg.reload(); };
  const del = async (id: number) => { if (!confirm('Remove this number? Past calls keep their history.')) return; await api('/numbers/' + id, { method: 'DELETE' }); cfg.reload(); };
  return <>
    <div className="ph"><div><h1>{t('Numbers')}</h1><p>UAE virtual numbers. Marketing calls must use local numbers registered under your company licence.</p></div><span className="sp" /><button className="btn pri" onClick={() => { setErr(''); setAdd(true); }}>Add number</button></div>
    <div className="card"><div className="notice">Real numbers come from a UAE-licensed carrier (e&amp;, du or a partner). Add the number here once the carrier has activated it. Activation can take several weeks and usually needs a trade licence.</div>
      <div className="tw"><table><thead><tr><th>Number</th><th>Label</th><th>Type</th><th>Licence ref</th><th>Team</th><th>Status</th><th></th></tr></thead><tbody>
        {cfg.data?.numbers.map((n: any) => <tr key={n.id}><td><b>{n.number}</b></td><td>{n.label || '—'}</td><td>{n.type.replace('_', ' ')}</td><td>{n.trade_licence_ref || '—'}</td>
          <td><select style={{ width: 150, padding: '3px 6px' }} value={n.team_id || ''} onChange={e => upd(n.id, { team_id: Number(e.target.value) || null })} aria-label="Team"><option value="">All teams</option>{cfg.data.teams.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
          <td>{n.compliance_blocked ? <span className="pill bad">compliance block</span> : <span className="pill ok">{n.status}</span>}</td>
          <td className="right"><button className="btn sm" onClick={() => upd(n.id, { compliance_blocked: !n.compliance_blocked })}>{n.compliance_blocked ? 'Unblock' : 'Block'}</button> <button className="btn sm" onClick={() => del(n.id)}>Remove</button></td></tr>)}</tbody></table>
        {cfg.data && !cfg.data.numbers.length && <Empty>No numbers yet</Empty>}</div></div>
    {add && <Modal title="Add UAE number" onClose={() => setAdd(false)}><form onSubmit={save}><label htmlFor="nn">Number</label><input id="nn" required value={f.number} onChange={e => setF({ ...f, number: e.target.value })} />
      <label>Label</label><input value={f.label} onChange={e => setF({ ...f, label: e.target.value })} placeholder="Dubai sales line" /><label>Type</label><select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option value="local">Local</option><option value="toll_free">Toll free (800)</option></select>
      <label>Trade licence reference</label><input value={f.trade_licence_ref} onChange={e => setF({ ...f, trade_licence_ref: e.target.value })} />{err && <div className="err">{err}</div>}<div className="row mt"><button className="btn pri">Add</button><button type="button" className="btn" onClick={() => setAdd(false)}>Cancel</button></div></form></Modal>}
  </>;
}

export function TeamPage() {
  const { me, toast } = useApp(); const admin = me.user.role === 'admin' || me.user.role === 'super_admin'; const users = useLoad(() => api('/users'), []); const teams = useLoad(() => api('/teams'), []); const orgs = useLoad(() => admin ? api('/orgs') : Promise.resolve([]), []);
  const [add, setAdd] = useState(false); const [tn, setTn] = useState(''); const [on, setOn] = useState(''); const [f, setF] = useState<any>({ name: '', email: '', password: '', role: 'agent', team_id: '' }); const [err, setErr] = useState(''); const [docs, setDocs] = useState<any>(null);
  const save = async (e: React.FormEvent) => { e.preventDefault(); try { await api('/users', { body: { ...f, team_id: Number(f.team_id) || null } }); setAdd(false); setF({ name: '', email: '', password: '', role: 'agent', team_id: '' }); toast('User created'); users.reload(); } catch (x: any) { setErr(x.message); } };
  const patch = async (id: number, body: any) => { try { await api('/users/' + id, { method: 'PATCH', body }); users.reload(); } catch (e: any) { toast(e.message, true); } };
  const force = async (id: number) => { await api(`/users/${id}/force-logout`, { body: {} }); toast('Signed out'); users.reload(); };
  const addTeam = async () => { if (!tn.trim()) return; await api('/teams', { body: { name: tn } }); setTn(''); teams.reload(); };
  const delTeam = async (id: number) => { await api('/teams/' + id, { method: 'DELETE' }); teams.reload(); users.reload(); };
  const addOrg = async () => { if (!on.trim()) return; try { await api('/orgs', { body: { name: on } }); setOn(''); orgs.reload(); toast('Organization created'); } catch (e: any) { toast(e.message, true); } };
  const setKyc = async (id: number, kyc_status: string) => { await api('/orgs/' + id, { method: 'PATCH', body: { kyc_status } }); orgs.reload(); };
  return <>
    <div className="ph"><div><h1>{t('Team')}</h1><p>People, teams and live status</p></div><span className="sp" />{admin && <button className="btn pri" onClick={() => { setErr(''); setAdd(true); }}>Add user</button>}</div>
    <div className="card"><div className="tw"><table><thead><tr><th>Name</th><th>Role</th><th>Team</th><th>Ext</th><th>Live status</th><th>Account</th><th></th></tr></thead><tbody>
      {users.data?.map((x: any) => <tr key={x.id}><td><div className="row"><Avatar name={x.name} /><div><div>{x.name}</div><div className="mute" style={{ fontSize: 12 }}>{x.email}</div></div></div></td>
        <td>{admin && x.role !== 'super_admin' ? <select style={{ width: 110, padding: '3px 6px' }} value={x.role} onChange={e => patch(x.id, { role: e.target.value })} aria-label="Role"><option>admin</option><option>manager</option><option>agent</option></select> : x.role.replace('_', ' ')}</td>
        <td>{admin ? <select style={{ width: 140, padding: '3px 6px' }} value={x.team_id || ''} onChange={e => patch(x.id, { team_id: Number(e.target.value) || null })} aria-label="Team"><option value="">—</option>{teams.data?.map((tm: any) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}</select> : x.team || '—'}</td>
        <td>{x.extension}</td><td><span className={'dot ' + x.presence} /> {x.presence}{x.break_reason ? ` (${x.break_reason})` : ''}</td><td><span className={'pill ' + (x.status === 'active' ? 'ok' : 'bad')}>{x.status}</span></td>
        <td className="right">{admin && x.id !== me.user.id && <><button className="btn sm" onClick={() => patch(x.id, { status: x.status === 'active' ? 'disabled' : 'active' })}>{x.status === 'active' ? 'Disable' : 'Enable'}</button> <button className="btn sm" onClick={() => force(x.id)}>Sign out</button></>}</td></tr>)}</tbody></table></div></div>
    <div className="grid g3 mt"><div className="card"><h3>Teams</h3>{teams.data?.map((x: any) => <div key={x.id} className="row" style={{ padding: '5px 0' }}><span>{x.name}</span><span className="mute">{x.members} members</span><span className="sp" />{admin && <button className="btn sm" onClick={() => delTeam(x.id)}>Remove</button>}</div>)}
      {admin && <div className="row mt"><input placeholder="New team name" value={tn} onChange={e => setTn(e.target.value)} aria-label="New team name" /><button className="btn" onClick={addTeam}>Add</button></div>}</div>
      {admin && <div className="card" style={{ gridColumn: 'span 2' }}><h3>Organizations</h3><div className="mute" style={{ fontSize: 12 }}>KYC documents are stored privately in Cloudflare R2.</div>
        {orgs.data?.map((o: any) => <div key={o.id} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}><b>{o.name}</b><span className="pill gray">{o.type}</span><span className="mute">{o.users} users</span><span className={'pill ' + (o.kyc_status === 'approved' ? 'ok' : 'warn')}>KYC {o.kyc_status}</span><span className="sp" />
          {me.user.role === 'super_admin' && o.kyc_status !== 'approved' && <button className="btn sm" onClick={() => setKyc(o.id, 'approved')}>Approve KYC</button>}<button className="btn sm" onClick={() => setDocs(o)}>Documents</button></div>)}
        {me.user.role === 'super_admin' && <div className="row mt"><input placeholder="New organization name" value={on} onChange={e => setOn(e.target.value)} aria-label="New organization name" /><button className="btn" onClick={addOrg}>Create</button></div>}</div>}</div>
    {add && <Modal title="Add user" onClose={() => setAdd(false)}><form onSubmit={save}><label htmlFor="un">Name</label><input id="un" required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /><label htmlFor="ue">Email</label><input id="ue" type="email" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
      <label htmlFor="up">Temporary password</label><input id="up" type="password" required minLength={8} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /><div className="row"><div style={{ flex: 1 }}><label>Role</label><select value={f.role} onChange={e => setF({ ...f, role: e.target.value })}><option>agent</option><option>manager</option><option>admin</option></select></div>
      <div style={{ flex: 1 }}><label>Team</label><select value={f.team_id} onChange={e => setF({ ...f, team_id: e.target.value })}><option value="">—</option>{teams.data?.map((tm: any) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}</select></div></div>{err && <div className="err">{err}</div>}<div className="row mt"><button className="btn pri">Create</button><button type="button" className="btn" onClick={() => setAdd(false)}>Cancel</button></div></form></Modal>}
    {docs && <OrgDocs org={docs} onClose={() => setDocs(null)} />}
  </>;
}
function OrgDocs({ org, onClose }: any) {
  const { toast } = useApp(); const d = useLoad(() => api(`/orgs/${org.id}/documents`), [org.id]); const file = useRef<HTMLInputElement>(null);
  const up = async (f?: File) => { if (!f) return; const res = await fetch(`/api/orgs/${org.id}/documents?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: await f.arrayBuffer(), credentials: 'same-origin' }); const j: any = await res.json(); if (!res.ok) toast(j.error, true); else { toast('Uploaded'); d.reload(); } };
  return <Modal title={`Documents: ${org.name}`} onClose={onClose}><div className="mute">Trade licence, ID and other KYC files (max 5 MB each).</div>
    {d.data?.map((x: any) => <div key={x.id} className="row" style={{ padding: '6px 0' }}><a href={`/api/documents/${x.id}/file`}>{x.name}</a><span className="mute">{Math.round(x.size / 1024)} KB · {fmtDate(x.created_at)}</span></div>)}{d.data && !d.data.length && <Empty>No documents yet</Empty>}
    <input ref={file} type="file" hidden onChange={e => up(e.target.files?.[0])} /><div className="mt"><button className="btn pri" onClick={() => file.current?.click()}>Upload file</button></div></Modal>;
}
