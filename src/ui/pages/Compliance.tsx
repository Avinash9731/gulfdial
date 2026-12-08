import React, { useRef, useState } from 'react';
import { api, fmtDate } from '../api';
import { useApp } from '../ctx';
import { t } from '../i18n';
import { Empty, Switch, useLoad } from '../ui';

export default function Compliance() {
  const { me, toast, refresh } = useApp(); const admin = me.user.role === 'admin' || me.user.role === 'super_admin'; const bl = useLoad(() => api('/blocked'), []);
  const [chk, setChk] = useState(''); const [res, setRes] = useState<any>(null); const [add, setAdd] = useState({ phone: '', reason: '' }); const file = useRef<HTMLInputElement>(null);
  const check = async () => { try { setRes(await api('/compliance/check', { body: { phone: chk } })); } catch (e: any) { toast(e.message, true); } };
  const addBlock = async () => { try { await api('/blocked', { body: add }); setAdd({ phone: '', reason: '' }); bl.reload(); toast('Number blocked'); } catch (e: any) { toast(e.message, true); } };
  const del = async (id: number) => { await api('/blocked/' + id, { method: 'DELETE' }); bl.reload(); };
  const toggle = async (k: string, v: boolean) => { try { await api('/orgs/' + me.org.id, { method: 'PATCH', body: { [k]: v } }); await refresh(); toast('Saved'); } catch (e: any) { toast(e.message, true); } };
  const upload = async (f?: File) => { if (!f) return; try { const x = await api('/blocked/dncr-upload', { text: await f.text() }); toast(`Added ${x.added} numbers`); bl.reload(); } catch (e: any) { toast(e.message, true); } if (file.current) file.current.value = ''; };
  return <>
    <div className="ph"><div><h1>{t('Compliance')}</h1><p>UAE telemarketing rules applied before every outbound call</p></div></div>
    <div className="grid g3"><div className="card"><h3>Rules enforced</h3><ul style={{ paddingInlineStart: 18, margin: '8px 0' }}>
      <li>Marketing calls only between 9am and 6pm UAE time</li><li>Numbers on the Do Not Call Registry are never dialled</li><li>No second call to a number on the same day</li><li>Max two unanswered tries per number per week</li><li>Callers use local numbers under the company licence</li><li>Calls are recorded and the customer is told at the start</li></ul>
      <div className="mute" style={{ fontSize: 12 }}>Based on UAE Cabinet Resolution 56 of 2024. Your business may also need TDRA telemarketing approval. This tool helps, it is not legal advice.</div></div>
      <div className="card"><h3>Organization settings</h3><Switch label="Enforce 9am-6pm calling window" hint="Turn off only for service calls, not marketing" on={!!me.org.enforce_hours} set={v => admin && toggle('enforce_hours', v)} /><Switch label="Record calls" hint="Agents see a recording reminder on every call" on={!!me.org.record_calls} set={v => admin && toggle('record_calls', v)} />{!admin && <div className="mute" style={{ fontSize: 12 }}>Only admins can change these.</div>}</div>
      <div className="card"><h3>Check a number</h3><div className="row mt"><input placeholder="+971 50 123 4567" value={chk} onChange={e => setChk(e.target.value)} aria-label="Number to check" /><button className="btn pri" disabled={!chk} onClick={check}>Check</button></div>
        {res && <div className={res.ok ? 'notice' : 'blk'} style={res.ok ? { background: 'var(--okbg)', color: 'var(--ok)' } : undefined}>{res.ok ? 'OK to call right now' : res.reason}</div>}</div></div>
    <div className="card mt"><div className="row"><h3>Blocked and Do Not Call numbers</h3><span className="sp" />{admin && <><input ref={file} type="file" accept=".csv,.txt" hidden onChange={e => upload(e.target.files?.[0])} /><button className="btn" onClick={() => file.current?.click()}>Upload registry list (CSV)</button></>}</div>
      <div className="row mt"><input style={{ maxWidth: 200 }} placeholder="+971 50 123 4567" value={add.phone} onChange={e => setAdd({ ...add, phone: e.target.value })} aria-label="Number to block" /><input style={{ maxWidth: 260 }} placeholder="Reason (optional)" value={add.reason} onChange={e => setAdd({ ...add, reason: e.target.value })} aria-label="Reason" /><button className="btn" disabled={!add.phone} onClick={addBlock}>Block number</button></div>
      <div className="tw mt"><table><thead><tr><th>Number</th><th>List</th><th>Reason</th><th>Added</th><th></th></tr></thead><tbody>{bl.data?.map((x: any) => <tr key={x.id}><td>{x.phone}</td><td><span className={'pill ' + (x.source === 'dncr' ? 'warn' : 'gray')}>{x.source === 'dncr' ? 'Do Not Call' : 'internal'}</span></td><td>{x.reason || '—'}</td><td>{fmtDate(x.created_at)}</td><td className="right">{x.source === 'internal' && <button className="btn sm" onClick={() => del(x.id)}>Remove</button>}</td></tr>)}</tbody></table>{bl.data && !bl.data.length && <Empty>No blocked numbers</Empty>}</div></div>
  </>;
}
