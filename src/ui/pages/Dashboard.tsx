import React, { useState } from 'react';
import { api, fmtDur } from '../api';
import { useApp } from '../ctx';
import { t } from '../i18n';
import { AreaChart, Empty, Kpi, Pill, useLoad } from '../ui';

export default function Dashboard() {
  const { me, toast } = useApp(); const u = me.user; const [range, setRange] = useState<'today' | 'week' | 'month'>('today');
  const tzo = -new Date().getTimezoneOffset();
  const s = useLoad(() => api(`/stats?range=${range}&tzo=${tzo}`), [range]);
  const tasks = useLoad(() => api('/tasks?mine=1'), []);
  const camps = useLoad(() => api('/campaigns'), []);
  const d = s.data; const c = d?.current, p = d?.previous;
  const upcoming = (tasks.data || []).filter((x: any) => !x.done).slice(0, 5);
  return <>
    <div className="ph"><div><h1>{t('Dashboard')}</h1><p>{u.role === 'agent' ? 'Your calls' : me.org.name} · live metrics and insights</p></div><span className="sp" />
      <div className="seg">{(['today', 'week', 'month'] as const).map(r => <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{t(r[0].toUpperCase() + r.slice(1))}</button>)}</div>
      <button className="btn" onClick={() => window.dispatchEvent(new Event('softphone:sim-inbound'))}>Simulate inbound call</button></div>
    {s.err && <div className="err">{s.err}</div>}
    {c && p && <div className="grid g7">
      <Kpi label={t('Total calls')} value={c.total} cur={c.total} prev={p.total} />
      <Kpi label={t('Connected calls')} value={c.connected} cur={c.connected} prev={p.connected} />
      <Kpi label={t('Avg. talk time')} value={fmtDur(c.avgTalk)} cur={c.avgTalk} prev={p.avgTalk} />
      <Kpi label={t('Inbound')} value={c.inbound} cur={c.inbound} prev={p.inbound} />
      <Kpi label={t('Outbound')} value={c.outbound} cur={c.outbound} prev={p.outbound} />
      <Kpi label="Progressive" value={c.progressive} cur={c.progressive} prev={p.progressive} />
      <Kpi label="Predictive" value={c.predictive} cur={c.predictive} prev={p.predictive} />
      <Kpi label="Blocked by rules" value={c.blocked} cur={c.blocked} prev={p.blocked} />
    </div>}
    <div className="grid g2 mt">
      <div className="card"><div className="row"><h3>Call volume</h3><span className="sp" /><span className="chip"><i style={{ background: '#6366f1', width: 8, height: 8, borderRadius: 4 }} />Inbound</span><span className="chip"><i style={{ background: '#0f9d8a', width: 8, height: 8, borderRadius: 4 }} />Outbound</span></div>
        <div className="mute" style={{ fontSize: 12 }}>{range === 'today' ? 'By hour (your local time)' : 'By day'}</div>{d ? <AreaChart data={d.buckets} /> : <Empty>Loading…</Empty>}</div>
      <div className="card"><h3>Tasks</h3><div className="mute" style={{ fontSize: 12, marginBottom: 6 }}>Next up</div>
        {upcoming.length ? upcoming.map((x: any) => <div key={x.id} className="row" style={{ padding: '5px 0', borderBottom: '1px solid var(--line)' }}><span className="pill gray">{x.type.replace('_', ' ')}</span><span>{x.title}</span></div>) : <Empty>No open tasks</Empty>}
        <div className="mt"><a href="/calendar">Open calendar →</a></div></div>
    </div>
    {d && d.teams.length > 0 && <div className="card mt"><h3>Team productivity</h3><div className="mute" style={{ fontSize: 12 }}>Score out of 100: connect rate (50), talk time (30), conversions (20)</div>
      <div className="tw"><table><thead><tr><th>Team</th><th>Score</th><th>Calls</th><th>Connected</th><th>Connect rate</th><th>Avg talk</th><th>Conversions</th></tr></thead><tbody>
        {d.teams.map((x: any) => <tr key={x.team}><td>{x.team}</td><td style={{ width: 160 }}><div className="row"><div className="bar" style={{ flex: 1 }}><i style={{ width: x.score + '%' }} /></div><b>{x.score}</b></div></td><td>{x.calls}</td><td>{x.connected}</td><td>{x.connectRate}%</td><td>{fmtDur(x.avgTalk)}</td><td>{x.conversions}</td></tr>)}</tbody></table></div></div>}
    {(camps.data || []).length > 0 && <div className="card mt"><h3>Campaigns</h3><div className="tw"><table><thead><tr><th>Name</th><th>Type</th><th>Status</th><th>Progress</th></tr></thead><tbody>
      {camps.data.slice(0, 5).map((x: any) => <tr key={x.id}><td>{x.name}</td><td>{x.type}</td><td><Pill s={x.status === 'running' ? 'completed' : x.status} /></td><td style={{ width: 200 }}><div className="bar"><i style={{ width: (x.total ? ((x.total - x.pending) / x.total) * 100 : 0) + '%' }} /></div><span className="mute" style={{ fontSize: 12 }}>{x.total - x.pending} of {x.total} contacts worked</span></td></tr>)}</tbody></table></div></div>}
  </>;
}
