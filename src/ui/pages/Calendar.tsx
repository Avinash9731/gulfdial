import React, { useState } from 'react';
import { api, fmtTime, qs } from '../api';
import { useApp } from '../ctx';
import { t } from '../i18n';
import { Empty, Modal, useLoad } from '../ui';

const TYPES = ['call', 'email', 'meeting', 'reminder', 'follow_up'];
export default function CalendarPage() {
  const { me, toast } = useApp(); const tz = me.user.timezone; const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState(new Date()); const [add, setAdd] = useState(false);
  const first = new Date(month); first.setDate(1 - first.getDay()); const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return d; });
  const r = useLoad(() => api('/tasks' + qs({ mine: 1, from: first.toISOString(), to: new Date(days[41].getTime() + 86400000).toISOString() })), [month.getTime()]);
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; const by: Record<string, any[]> = {}; (r.data || []).forEach((x: any) => (by[key(new Date(x.due_at))] ||= []).push(x));
  const today = key(new Date()); const dayTasks = by[key(sel)] || []; const inMonth = (r.data || []).filter((x: any) => new Date(x.due_at).getMonth() === month.getMonth());
  const toggle = async (x: any) => { await api('/tasks/' + x.id, { method: 'PATCH', body: { done: !x.done } }); r.reload(); };
  const del = async (x: any) => { await api('/tasks/' + x.id, { method: 'DELETE' }); r.reload(); };
  return <>
    <div className="ph"><div><h1>{t('Calendar')}</h1><p>{me.user.name} · scheduled tasks</p></div><span className="sp" /><button className="btn pri" onClick={() => setAdd(true)}>New task</button></div>
    <div className="grid g2"><div className="card"><div className="row" style={{ marginBottom: 10 }}><button className="btn sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Previous month">‹</button><h3>{month.toLocaleString('en-GB', { month: 'long', year: 'numeric' })}</h3><button className="btn sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Next month">›</button><span className="sp" /><span className="mute">{inMonth.length} tasks this month</span><button className="btn sm" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSel(d); }}>Today</button></div>
      <div className="cal">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="h">{d}</div>)}{days.map(d => { const k = key(d); const n = by[k]?.length || 0; return <div key={k} className={'d' + (k === today ? ' today' : '') + (k === key(sel) ? ' sel' : '') + (d.getMonth() !== month.getMonth() ? ' off' : '')} onClick={() => setSel(d)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setSel(d)}>{d.getDate()}{n > 0 && <div><span className="pill" style={{ fontSize: 10 }}>{n} task{n > 1 ? 's' : ''}</span></div>}</div>; })}</div></div>
      <div className="card"><h3>{sel.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        {dayTasks.length ? dayTasks.map(x => <div key={x.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}><input type="checkbox" style={{ width: 18 }} checked={!!x.done} onChange={() => toggle(x)} aria-label={'Done: ' + x.title} /><div><div style={{ textDecoration: x.done ? 'line-through' : 'none' }}>{x.title}</div><div className="mute" style={{ fontSize: 12 }}>{fmtTime(x.due_at, tz)} · {x.type.replace('_', ' ')}</div></div><span className="sp" /><button className="btn sm" onClick={() => del(x)} aria-label="Delete task">✕</button></div>) : <Empty>Nothing scheduled</Empty>}
        <div className="mt"><button className="btn" onClick={() => setAdd(true)}>Add a task</button></div></div></div>
    {add && <NewTask day={sel} onClose={() => setAdd(false)} onSaved={() => { setAdd(false); r.reload(); toast('Task added'); }} />}
  </>;
}
function NewTask({ day, onClose, onSaved }: any) {
  const pad = (n: number) => String(n).padStart(2, '0'); const [f, setF] = useState({ title: '', type: 'call', date: `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`, time: '10:00' }); const [err, setErr] = useState('');
  const save = async (e: React.FormEvent) => { e.preventDefault(); try { await api('/tasks', { body: { title: f.title, type: f.type, due_at: new Date(`${f.date}T${f.time}`).toISOString() } }); onSaved(); } catch (x: any) { setErr(x.message); } };
  return <Modal title="New task" onClose={onClose}><form onSubmit={save}><label htmlFor="tt">Title</label><input id="tt" required value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
    <label>Type</label><select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>{TYPES.map(x => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}</select>
    <div className="row"><div style={{ flex: 1 }}><label>Date</label><input type="date" required value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></div><div style={{ flex: 1 }}><label>Time</label><input type="time" required value={f.time} onChange={e => setF({ ...f, time: e.target.value })} /></div></div>
    {err && <div className="err">{err}</div>}<div className="row mt"><button className="btn pri">Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div></form></Modal>;
}
