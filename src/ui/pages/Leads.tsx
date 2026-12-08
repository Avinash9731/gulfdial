import React, { useRef, useState } from 'react';
import { api, fmtDate, qs } from '../api';
import { useApp } from '../ctx';
import { t } from '../i18n';
import { Empty, Modal, dial, useLoad } from '../ui';

export default function Leads() {
  const { me, toast } = useApp(); const cfg = useLoad(() => api('/config'), []); const [q, setQ] = useState(''); const [stage, setStage] = useState(''); const [page, setPage] = useState(1);
  const r = useLoad(() => api('/leads' + qs({ q, stage, page, per: 15 })), [q, stage, page]); const [add, setAdd] = useState(false); const [sel, setSel] = useState<any>(null);
  const file = useRef<HTMLInputElement>(null); const mgr = me.user.role !== 'agent'; const pages = Math.max(1, Math.ceil((r.data?.total || 0) / 15));
  const importCsv = async (f?: File) => { if (!f) return; try { const x = await api('/leads/import', { text: await f.text() }); toast(`Imported ${x.imported}, skipped ${x.skipped}`); r.reload(); } catch (e: any) { toast(e.message, true); } if (file.current) file.current.value = ''; };
  const changeStage = async (id: number, s: string) => { await api('/leads/' + id, { method: 'PATCH', body: { stage_id: Number(s) } }); r.reload(); };
  return <>
    <div className="ph"><div><h1>{t('Leads')}</h1><p>Contacts, stages and notes. Click Call to dial with UAE rules checked first.</p></div><span className="sp" />
      {mgr && <><input ref={file} type="file" accept=".csv" hidden onChange={e => importCsv(e.target.files?.[0])} /><button className="btn" onClick={() => file.current?.click()}>Import CSV</button></>}
      <button className="btn pri" onClick={() => setAdd(true)}>Add lead</button></div>
    <div className="card"><div className="row" style={{ marginBottom: 12 }}><input style={{ maxWidth: 260 }} placeholder="Search name, phone, company" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} aria-label="Search leads" />
      <select style={{ width: 160 }} value={stage} onChange={e => { setStage(e.target.value); setPage(1); }} aria-label="Stage"><option value="">All stages</option>{cfg.data?.stages.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <span className="sp" /><span className="mute">{r.data?.total ?? 0} leads</span></div>
      <div className="tw"><table><thead><tr><th>Name</th><th>Phone</th><th>Company</th><th>Stage</th><th>Source</th><th>Owner</th><th>Added</th><th></th></tr></thead><tbody>
        {r.data?.rows.map((x: any) => <tr key={x.id}><td><a href="#" onClick={e => { e.preventDefault(); setSel(x); }}>{x.name}</a></td><td>{x.phone}</td><td>{x.company || '—'}</td>
          <td><select style={{ width: 130, padding: '3px 6px' }} value={x.stage_id || ''} onChange={e => changeStage(x.id, e.target.value)} aria-label={'Stage for ' + x.name}><option value="">—</option>{cfg.data?.stages.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>
          <td>{x.source || '—'}</td><td>{x.owner || '—'}</td><td>{fmtDate(x.created_at, me.user.timezone).split(',')[0]}</td><td><button className="btn sm pri" onClick={() => dial({ to: x.phone, lead_id: x.id, contact_name: x.name })}>Call</button></td></tr>)}</tbody></table>
        {r.data && !r.data.rows.length && <Empty>No leads found</Empty>}</div>
      <div className="row mt"><span className="sp" /><button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Prev</button><span>{page} / {pages}</span><button className="btn sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button></div></div>
    {add && <AddLead cfg={cfg.data} onClose={() => setAdd(false)} onSaved={() => { setAdd(false); r.reload(); }} />}
    {sel && <LeadDetail lead={sel} onClose={() => setSel(null)} />}
  </>;
}
function AddLead({ cfg, onClose, onSaved }: any) {
  const { toast } = useApp(); const [f, setF] = useState<any>({ name: '', phone: '', email: '', company: '', stage_id: cfg?.stages[0]?.id || '', source_id: '' }); const [err, setErr] = useState('');
  const save = async (e: React.FormEvent) => { e.preventDefault(); try { await api('/leads', { body: { ...f, stage_id: Number(f.stage_id) || null, source_id: Number(f.source_id) || null } }); toast('Lead added'); onSaved(); } catch (x: any) { setErr(x.message); } };
  const s = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return <Modal title="Add lead" onClose={onClose}><form onSubmit={save}>
    <label htmlFor="ln">Name</label><input id="ln" required value={f.name} onChange={s('name')} /><label htmlFor="lp">Phone</label><input id="lp" required placeholder="+971 50 123 4567" value={f.phone} onChange={s('phone')} />
    <label htmlFor="le">Email</label><input id="le" type="email" value={f.email} onChange={s('email')} /><label htmlFor="lc">Company</label><input id="lc" value={f.company} onChange={s('company')} />
    <div className="row"><div style={{ flex: 1 }}><label>Stage</label><select value={f.stage_id} onChange={s('stage_id')}>{cfg?.stages.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div><div style={{ flex: 1 }}><label>Source</label><select value={f.source_id} onChange={s('source_id')}><option value="">—</option>{cfg?.sources.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div></div>
    {err && <div className="err">{err}</div>}<div className="row mt"><button className="btn pri">Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div></form></Modal>;
}
function LeadDetail({ lead, onClose }: any) {
  const { me, toast } = useApp(); const n = useLoad(() => api(`/leads/${lead.id}/notes`), [lead.id]); const calls = useLoad(() => api('/calls' + qs({ q: lead.phone, per: 10 })), [lead.id]); const [body, setBody] = useState('');
  const add = async () => { try { await api(`/leads/${lead.id}/notes`, { body: { body } }); setBody(''); n.reload(); } catch (e: any) { toast(e.message, true); } };
  return <Modal title={lead.name} onClose={onClose} wide><div className="mute">{lead.phone} · {lead.company || 'No company'} · {lead.email || 'No email'}</div>
    <div className="row mt"><button className="btn pri" onClick={() => { onClose(); dial({ to: lead.phone, lead_id: lead.id, contact_name: lead.name }); }}>Call now</button></div>
    <label>Add note</label><div className="row"><input value={body} onChange={e => setBody(e.target.value)} placeholder="What was discussed?" /><button className="btn" disabled={!body.trim()} onClick={add}>Add</button></div>
    <h3 className="mt">Notes</h3>{n.data?.length ? n.data.map((x: any) => <div key={x.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}><div>{x.body}</div><div className="mute" style={{ fontSize: 12 }}>{x.author} · {fmtDate(x.created_at, me.user.timezone)}</div></div>) : <div className="mute">No notes yet</div>}
    <h3 className="mt">Call history</h3>{calls.data?.rows.length ? calls.data.rows.map((x: any) => <div key={x.id} className="row" style={{ padding: '4px 0' }}><span>{fmtDate(x.started_at, me.user.timezone)}</span><span className="pill gray">{x.direction}</span><span>{x.status}</span><span className="mute">{x.disposition || ''}</span></div>) : <div className="mute">No calls</div>}
  </Modal>;
}
