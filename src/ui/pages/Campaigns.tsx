import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useApp } from '../ctx';
import { t } from '../i18n';
import { Empty, Modal, Pill, dial, useLoad } from '../ui';

const TYPE_HINT: Record<string, string> = { manual: 'Agent picks and dials each contact', progressive: 'Next contact is shown as soon as the agent is free', predictive: 'System dials several lines at once based on answer rate' };

export function Campaigns() {
  const { toast } = useApp(); const r = useLoad(() => api('/campaigns'), []); const cfg = useLoad(() => api('/config'), []); const [add, setAdd] = useState(false); const [open, setOpen] = useState<number | null>(null);
  const setStatus = async (id: number, status: string) => { try { await api('/campaigns/' + id, { method: 'PATCH', body: { status } }); r.reload(); } catch (e: any) { toast(e.message, true); } };
  return <>
    <div className="ph"><div><h1>{t('Campaigns')}</h1><p>Manual, progressive and predictive calling lists</p></div><span className="sp" /><button className="btn pri" onClick={() => setAdd(true)}>New campaign</button></div>
    <div className="card"><div className="tw"><table><thead><tr><th>Name</th><th>Type</th><th>Number</th><th>Agents</th><th>Progress</th><th>Status</th><th></th></tr></thead><tbody>
      {r.data?.map((x: any) => <tr key={x.id}><td><a href="#" onClick={e => { e.preventDefault(); setOpen(x.id); }}>{x.name}</a></td><td>{x.type}</td><td>{x.number || '—'}</td><td>{x.agents}</td>
        <td style={{ width: 180 }}><div className="bar"><i style={{ width: (x.total ? ((x.total - x.pending) / x.total) * 100 : 0) + '%' }} /></div><span className="mute" style={{ fontSize: 12 }}>{x.total - x.pending} / {x.total}</span></td><td><Pill s={x.status === 'running' ? 'completed' : x.status === 'paused' ? 'voicemail' : 'draft'} /> <span className="mute">{x.status}</span></td>
        <td className="right">{x.status !== 'running' ? <button className="btn sm pri" disabled={!x.total || !x.agents} title={!x.total ? 'Add contacts first' : !x.agents ? 'Assign agents first' : ''} onClick={() => setStatus(x.id, 'running')}>Start</button> : <button className="btn sm" onClick={() => setStatus(x.id, 'paused')}>Pause</button>}</td></tr>)}</tbody></table>
      {r.data && !r.data.length && <Empty>No campaigns yet</Empty>}</div></div>
    {add && <NewCampaign cfg={cfg.data} onClose={() => setAdd(false)} onSaved={() => { setAdd(false); r.reload(); }} />}
    {open && <CampaignDetail id={open} onClose={() => { setOpen(null); r.reload(); }} />}
  </>;
}
function NewCampaign({ cfg, onClose, onSaved }: any) {
  const { toast } = useApp(); const [f, setF] = useState<any>({ name: '', type: 'manual', number_id: cfg?.numbers[0]?.id || '', agents: [] }); const [err, setErr] = useState('');
  const save = async (e: React.FormEvent) => { e.preventDefault(); try { await api('/campaigns', { body: { ...f, number_id: Number(f.number_id) || null } }); toast('Campaign created. Add contacts, then start it.'); onSaved(); } catch (x: any) { setErr(x.message); } };
  const tog = (id: number) => setF({ ...f, agents: f.agents.includes(id) ? f.agents.filter((a: number) => a !== id) : [...f.agents, id] });
  return <Modal title="New campaign" onClose={onClose}><form onSubmit={save}><label htmlFor="cn">Name</label><input id="cn" required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
    <label>Dialer type</label><select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>{Object.keys(TYPE_HINT).map(x => <option key={x}>{x}</option>)}</select><div className="mute" style={{ fontSize: 12 }}>{TYPE_HINT[f.type]}</div>
    <label>Calling from</label><select value={f.number_id} onChange={e => setF({ ...f, number_id: e.target.value })}>{cfg?.numbers.map((n: any) => <option key={n.id} value={n.id}>{n.label || n.type} · {n.number}</option>)}</select>
    <label>Agents</label>{cfg?.agents.map((a: any) => <label key={a.id} style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--ink)', fontSize: 14, margin: '4px 0' }}><input type="checkbox" style={{ width: 16 }} checked={f.agents.includes(a.id)} onChange={() => tog(a.id)} />{a.name}</label>)}
    {err && <div className="err">{err}</div>}<div className="row mt"><button className="btn pri">Create</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div></form></Modal>;
}
function CampaignDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const { toast } = useApp(); const d = useLoad(() => api('/campaigns/' + id), [id]); const pace = useLoad(() => api(`/campaigns/${id}/pacing`).catch(() => null), [id]); const file = useRef<HTMLInputElement>(null);
  const fromLeads = async () => { const x = await api(`/campaigns/${id}/contacts`, { body: { from_leads: true } }); toast(`Added ${x.added}, skipped ${x.skipped}`); d.reload(); };
  const csv = async (f?: File) => { if (!f) return; try { const x = await api(`/campaigns/${id}/contacts`, { text: await f.text() }); toast(`Added ${x.added}, skipped ${x.skipped}`); d.reload(); } catch (e: any) { toast(e.message, true); } };
  const c = d.data?.campaign;
  return <Modal title={c?.name || 'Campaign'} onClose={onClose} wide>{c && <>
    <div className="row"><span className="pill">{c.type}</span><Pill s={c.status === 'running' ? 'completed' : 'draft'} /><span className="mute">{d.data.agents.map((a: any) => a.name).join(', ') || 'No agents'}</span></div>
    {c.type === 'predictive' && pace.data && <div className="notice" style={{ background: 'var(--accbg)', color: 'var(--acc2)' }}>Pacing: answer rate {Math.round(pace.data.answerRate * 100)}% → dial {pace.data.ratio} lines per free agent ({pace.data.agentsFree} free now). Abandon rate is capped at {pace.data.abandonCap * 100}%.</div>}
    <div className="row mt"><button className="btn" onClick={fromLeads}>Add all leads</button><input ref={file} type="file" accept=".csv" hidden onChange={e => csv(e.target.files?.[0])} /><button className="btn" onClick={() => file.current?.click()}>Upload CSV (name, phone)</button></div>
    <div className="tw mt"><table><thead><tr><th>Name</th><th>Phone</th><th>Status</th><th>Attempts</th></tr></thead><tbody>{d.data.contacts.map((x: any) => <tr key={x.id}><td>{x.name || '—'}</td><td>{x.phone}</td><td><span className={'pill ' + (x.status === 'dnc' ? 'bad' : x.status === 'done' ? 'ok' : 'gray')}>{x.status === 'dnc' ? 'do not call' : x.status}</span></td><td>{x.attempts}</td></tr>)}</tbody></table>{!d.data.contacts.length && <Empty>No contacts yet</Empty>}</div></>}</Modal>;
}

export function MyCampaigns() {
  const { toast } = useApp(); const r = useLoad(() => api('/campaigns?mine=1'), []); const [active, setActive] = useState<any>(null); const [cur, setCur] = useState<any>(null); const [msg, setMsg] = useState(''); const [auto, setAuto] = useState(true);
  const next = async (camp = active) => { if (!camp) return; setMsg(''); try { const x = await api(`/campaigns/${camp.id}/next`, { body: {} }); setCur(x.contact); if (!x.contact) setMsg(x.blocked || (x.done ? 'All contacts worked. Nice job!' : 'No eligible contacts right now')); } catch (e: any) { toast(e.message, true); } };
  const callIt = (c = cur, camp = active) => c && dial({ to: c.phone, contact_name: c.name, campaign_id: camp.id, campaign_contact_id: c.id, call_type: camp.type });
  const ref = useRef({ active, auto, next }); ref.current = { active, auto, next };
  useEffect(() => { const h = async () => { const s = ref.current; if (!s.active) return; await s.next(); }; window.addEventListener('softphone:ended', h); return () => window.removeEventListener('softphone:ended', h); }, []);
  const start = (camp: any) => { setActive(camp); setCur(null); next(camp); };
  return <>
    <div className="ph"><div><h1>{t('My campaigns')}</h1><p>Campaigns assigned to you. Progressive campaigns serve the next contact automatically.</p></div></div>
    {!active ? <div className="grid g3">{r.data?.map((x: any) => <div key={x.id} className="card"><div className="row"><h3>{x.name}</h3><span className="sp" /><span className="pill">{x.type}</span></div><div className="mute" style={{ margin: '6px 0' }}>{TYPE_HINT[x.type]}</div>
      <div className="bar"><i style={{ width: (x.total ? ((x.total - x.pending) / x.total) * 100 : 0) + '%' }} /></div><div className="mute" style={{ fontSize: 12 }}>{x.pending} contacts left of {x.total}</div><div className="mt"><button className="btn pri" onClick={() => start(x)}>Start calling</button></div></div>)}
      {r.data && !r.data.length && <div className="card" style={{ gridColumn: '1/-1' }}><Empty>No campaigns to call right now. A running campaign appears here once you are added to it.</Empty></div>}</div>
    : <div className="card" style={{ maxWidth: 560 }}><div className="row"><h3>{active.name}</h3><span className="pill">{active.type}</span><span className="sp" /><button className="btn sm" onClick={() => { setActive(null); setCur(null); r.reload(); }}>Back</button></div>
      {cur ? <><div style={{ fontSize: 22, fontWeight: 600, marginTop: 14 }}>{cur.name || 'Unknown contact'}</div><div className="mute" style={{ fontSize: 16 }}>{cur.phone}</div><div className="mute">Attempts so far: {cur.attempts}</div>
        <div className="row mt"><button className="btn pri" onClick={() => callIt()}>Call now</button><button className="btn" onClick={() => next()}>Skip</button></div></>
        : <Empty>{msg || 'Loading next contact…'}</Empty>}
      {active.type === 'predictive' && <div className="notice mt">Predictive mode: with real carrier lines the system dials several numbers at once and connects answered calls to you. This demo serves one contact at a time.</div>}</div>}
  </>;
}
