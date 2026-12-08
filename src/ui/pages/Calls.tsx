import React, { useState } from 'react';
import { api, fmtDate, fmtDur, qs } from '../api';
import { useApp } from '../ctx';
import { t } from '../i18n';
import { Empty, Kpi, Modal, Pill, useLoad } from '../ui';

export default function Calls() {
  const { me } = useApp(); const tz = me.user.timezone; const cfg = useLoad(() => api('/config'), []);
  const [f, setF] = useState({ direction: '', type: '', status: 'all', disposition: 'all', q: '', range: 'today', page: 1, per: 20 }); const [view, setView] = useState<any>(null);
  const tzo = -new Date().getTimezoneOffset(); const DAY = 86400000; const mid = Math.floor((Date.now() + tzo * 60000) / DAY) * DAY - tzo * 60000;
  const from = f.range === 'today' ? mid : f.range === 'week' ? mid - 6 * DAY : f.range === 'month' ? mid - 29 * DAY : 0;
  const params = { direction: f.direction, type: f.type, status: f.status, disposition: f.disposition, q: f.q, from: from ? new Date(from).toISOString() : '', page: f.page, per: f.per };
  const r = useLoad(() => api('/calls' + qs(params)), [JSON.stringify(params)]); const sm = r.data?.summary;
  const set = (k: string, v: any) => setF(x => ({ ...x, [k]: v, page: k === 'page' ? v : 1 }));
  const pages = Math.max(1, Math.ceil((sm?.total || 0) / f.per));
  return <>
    <div className="ph"><div><h1>{t('Call management')}</h1><p>Full call history with recordings, outcomes and rule blocks</p></div><span className="sp" /><button className="btn" onClick={r.reload}>Refresh</button>
      <a className="btn" href={'/api/calls/export' + qs({ ...params, page: '', per: '' })}>Export CSV</a></div>
    {sm && <div className="grid g7"><Kpi label="Total calls" value={sm.total} /><Kpi label="Completed" value={sm.completed || 0} /><Kpi label="Missed" value={sm.missed || 0} /><Kpi label="Progressive" value={sm.progressive || 0} /><Kpi label="Predictive" value={sm.predictive || 0} /><Kpi label="Total talk time" value={fmtDur(sm.talk || 0)} /></div>}
    <div className="card mt"><div className="row" style={{ marginBottom: 12 }}>
      <input style={{ maxWidth: 220 }} placeholder="Search name or number" value={f.q} onChange={e => set('q', e.target.value)} aria-label="Search calls" />
      <div className="seg">{[['', 'All'], ['inbound', 'Inbound'], ['outbound', 'Outbound']].map(([v, l]) => <button key={v} className={f.direction === v ? 'on' : ''} onClick={() => set('direction', v)}>{l}</button>)}</div>
      <select style={{ width: 150 }} value={f.type} onChange={e => set('type', e.target.value)} aria-label="Dialer type"><option value="">All dialers</option><option value="manual">Manual</option><option value="progressive">Progressive</option><option value="predictive">Predictive</option></select>
      <select style={{ width: 130 }} value={f.range} onChange={e => set('range', e.target.value)} aria-label="Date range"><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option><option value="all">All time</option></select>
      <select style={{ width: 140 }} value={f.status} onChange={e => set('status', e.target.value)} aria-label="Status"><option value="all">All statuses</option>{['completed', 'missed', 'voicemail', 'failed', 'blocked'].map(x => <option key={x}>{x}</option>)}</select>
      <select style={{ width: 170 }} value={f.disposition} onChange={e => set('disposition', e.target.value)} aria-label="Outcome"><option value="all">All outcomes</option>{cfg.data?.dispositions.map((d: any) => <option key={d.id}>{d.name}</option>)}</select></div>
      {r.err && <div className="err">{r.err}</div>}
      <div className="tw"><table><thead><tr><th>#</th><th>Contact</th><th>Agent</th><th>Direction</th><th>Virtual number</th><th>Talk</th><th>Outcome</th><th>Status</th><th>Ended by</th><th>Date</th><th></th></tr></thead><tbody>
        {r.data?.rows.map((x: any, i: number) => <tr key={x.id}><td>{(f.page - 1) * f.per + i + 1}</td><td><div>{x.contact_name || 'Unknown'}</div><div className="mute" style={{ fontSize: 12 }}>{x.party}</div></td><td>{x.user_name}</td><td>{x.direction}{x.call_type !== 'manual' && x.call_type !== 'inbound' && <span className="pill gray" style={{ marginInlineStart: 6 }}>{x.call_type}</span>}</td><td>{x.virtual_number}</td><td>{x.talk_seconds ? fmtDur(x.talk_seconds) : '—'}</td><td>{x.disposition || '—'}</td><td><Pill s={x.status} /></td><td>{x.disconnected_by || '—'}</td><td>{fmtDate(x.started_at, tz)}</td><td><button className="btn sm" onClick={() => setView(x)}>View</button></td></tr>)}</tbody></table>
        {r.data && !r.data.rows.length && <Empty>No calls match these filters</Empty>}</div>
      <div className="row mt"><span className="mute">Showing {sm?.total ? (f.page - 1) * f.per + 1 : 0}–{Math.min(sm?.total || 0, f.page * f.per)} of {sm?.total || 0}</span><span className="sp" />
        <select style={{ width: 100 }} value={f.per} onChange={e => set('per', Number(e.target.value))} aria-label="Rows per page">{[10, 20, 50].map(n => <option key={n} value={n}>{n} / page</option>)}</select>
        <button className="btn sm" disabled={f.page <= 1} onClick={() => set('page', f.page - 1)}>‹ Prev</button><span>{f.page} / {pages}</span><button className="btn sm" disabled={f.page >= pages} onClick={() => set('page', f.page + 1)}>Next ›</button></div></div>
    {view && <Modal title="Call detail" onClose={() => setView(null)}>
      <div className="row"><b style={{ fontSize: 16 }}>{view.contact_name || 'Unknown'}</b><Pill s={view.status} /><span className="pill gray">{view.direction}</span></div><div className="mute">{view.party}</div>
      <div className="grid g3 mt" style={{ gridTemplateColumns: '1fr 1fr' }}>{[['From', view.direction === 'inbound' ? view.party : view.virtual_number], ['To', view.direction === 'inbound' ? view.virtual_number : view.party], ['Agent', view.user_name], ['Talk time', view.talk_seconds ? fmtDur(view.talk_seconds) : '—'], ['Outcome', view.disposition || '—'], ['Ended by', view.disconnected_by || '—'], ['Hang-up cause', view.hangup_cause || '—'], ['Started', fmtDate(view.started_at, tz)]].map(([k, v]) => <div key={k}><div className="mute" style={{ fontSize: 11 }}>{k}</div><div>{v}</div></div>)}</div>
      {view.block_reason && <div className="blk">Blocked: {view.block_reason}</div>}
      {view.notes && <><label>Notes</label><div>{view.notes}</div></>}
      <label>Recording</label>{view.recording_key ? <audio controls src={`/api/calls/${view.id}/recording`} style={{ width: '100%' }} /> : <div className="mute">{view.recording_notice ? 'No recording stored (simulated lines have no audio)' : 'Recording is off for this organization'}</div>}
    </Modal>}
  </>;
}
