import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, fmtDate } from '../api';
import { useApp } from '../ctx';
import { setLang, t } from '../i18n';
import { Switch, useLoad } from '../ui';
import { ringTone } from '../Softphone';

const COLORS = ['#0f9d8a', '#7c3aed', '#2563eb', '#d97706', '#db2777', '#0891b2', '#ea580c', '#475569'];
const TZ = ['Asia/Dubai', 'Asia/Kolkata', 'Europe/London', 'America/New_York'];
export default function Settings() {
  const [sp, setSp] = useSearchParams(); const tab = sp.get('tab') || 'profile';
  return <>
    <div className="ph"><div><h1>{t('Settings')}</h1><p>Manage your profile, security and softphone</p></div></div>
    <div className="grid" style={{ gridTemplateColumns: '200px 1fr' }}><div className="card" style={{ alignSelf: 'start' }}>{[['profile', 'Profile'], ['security', 'Security'], ['telephony', 'Telephony']].map(([k, l]) => <button key={k} className={'btn'} style={{ width: '100%', justifyContent: 'flex-start', marginBottom: 6, background: tab === k ? 'var(--accbg)' : undefined }} onClick={() => setSp({ tab: k })}>{l}</button>)}</div>
      <div>{tab === 'profile' && <Profile />}{tab === 'security' && <Security />}{tab === 'telephony' && <Telephony />}</div></div></>;
}
function Profile() {
  const { me, toast, refresh } = useApp(); const u = me.user; const [f, setF] = useState({ name: u.name, phone: u.phone || '', timezone: u.timezone, avatar_color: u.avatar_color, lang: u.lang || 'en' });
  const save = async () => { try { await api('/users/me', { method: 'PATCH', body: f }); setLang(f.lang); await refresh(); toast('Changes saved'); } catch (e: any) { toast(e.message, true); } };
  return <div className="card" style={{ maxWidth: 560 }}><h3>Profile</h3><div className="mute">Extension {u.extension} · {u.role.replace('_', ' ')} · member since {u.created_at.slice(0, 10)}</div>
    <label htmlFor="pn">Full name</label><input id="pn" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /><label>Email</label><input value={u.email} disabled /><div className="mute" style={{ fontSize: 12 }}>Email is tied to sign-in. Ask an admin to change it.</div>
    <label htmlFor="pp">Phone</label><input id="pp" placeholder="+971 50 123 4567" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
    <div className="row"><div style={{ flex: 1 }}><label>Time zone</label><select value={f.timezone} onChange={e => setF({ ...f, timezone: e.target.value })}>{TZ.map(z => <option key={z}>{z}</option>)}</select></div><div style={{ flex: 1 }}><label>Language</label><select value={f.lang} onChange={e => setF({ ...f, lang: e.target.value })}><option value="en">English</option><option value="ar">العربية (right-to-left)</option></select></div></div>
    <label>Avatar color</label><div className="row">{COLORS.map(c => <button key={c} aria-label={'Use color ' + c} onClick={() => setF({ ...f, avatar_color: c })} style={{ width: 28, height: 28, borderRadius: '50%', background: c, border: f.avatar_color === c ? '3px solid var(--ink)' : '2px solid var(--line)', cursor: 'pointer' }} />)}</div>
    <div className="mt"><button className="btn pri" onClick={save}>Save changes</button></div></div>;
}
function Security() {
  const { toast } = useApp(); const s = useLoad(() => api('/auth/sessions'), []); const [f, setF] = useState({ current: '', next: '', confirm: '' }); const [err, setErr] = useState('');
  const save = async () => { setErr(''); if (f.next !== f.confirm) return setErr('Passwords do not match'); try { await api('/auth/password', { body: { current: f.current, next: f.next } }); setF({ current: '', next: '', confirm: '' }); toast('Password updated'); } catch (e: any) { setErr(e.message); } };
  const revoke = async () => { await api('/auth/sessions/revoke-others', { body: {} }); toast('Other devices signed out'); s.reload(); };
  const active = s.data?.filter((x: any) => !x.logged_out_at) || [];
  return <><div className="card" style={{ maxWidth: 560 }}><h3>Change password</h3><label htmlFor="cp">Current password</label><input id="cp" type="password" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
    <label htmlFor="np">New password</label><input id="np" type="password" value={f.next} onChange={e => setF({ ...f, next: e.target.value })} autoComplete="new-password" /><label htmlFor="cf">Confirm new password</label><input id="cf" type="password" value={f.confirm} onChange={e => setF({ ...f, confirm: e.target.value })} autoComplete="new-password" />
    {err && <div className="err">{err}</div>}<div className="mt"><button className="btn pri" disabled={!f.current || !f.next} onClick={save}>Update password</button></div></div>
    <div className="card mt"><div className="row"><h3>Active sessions</h3><span className="sp" />{active.length > 1 && <button className="btn sm" onClick={revoke}>Sign out other devices</button>}</div>
      {active.map((x: any) => <div key={x.id} className="row" style={{ padding: '6px 0' }}><span>{(x.ua || 'Unknown device').slice(0, 60)}</span>{x.current && <span className="pill ok">This device</span>}<span className="sp" /><span className="mute">active {fmtDate(x.last_seen)}</span></div>)}</div>
    <div className="card mt"><h3>Login history</h3><div className="tw"><table><thead><tr><th>Device</th><th>Signed in</th><th>Signed out</th></tr></thead><tbody>{s.data?.slice(0, 12).map((x: any, i: number) => <tr key={i}><td>{(x.ua || 'Unknown').slice(0, 50)}</td><td>{fmtDate(x.created_at)}</td><td>{x.logged_out_at ? fmtDate(x.logged_out_at) : <span className="pill ok">active</span>}</td></tr>)}</tbody></table></div></div></>;
}
function Telephony() {
  const { me, toast, refresh } = useApp(); const u = me.user; const [devs, setDevs] = useState<MediaDeviceInfo[]>([]); const [perm, setPerm] = useState(false);
  const getDevs = async () => { try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(x => x.stop()); setPerm(true); setDevs(await navigator.mediaDevices.enumerateDevices()); } catch { toast('Microphone access was blocked', true); } };
  useEffect(() => { navigator.mediaDevices?.enumerateDevices().then(setDevs).catch(() => {}); }, []);
  const save = async (b: any) => { try { await api('/users/me', { method: 'PATCH', body: b }); await refresh(); toast('Saved'); } catch (e: any) { toast(e.message, true); } };
  const mics = devs.filter(d => d.kind === 'audioinput'), outs = devs.filter(d => d.kind === 'audiooutput');
  return <div className="card" style={{ maxWidth: 560 }}><h3>Telephony and softphone</h3><div className="mute">Changes apply straight away.</div>
    <div className="row"><div style={{ flex: 1 }}><label>Microphone</label><select><option>System default</option>{mics.map(d => <option key={d.deviceId}>{d.label || 'Microphone'}</option>)}</select></div><div style={{ flex: 1 }}><label>Speaker or headset</label><select><option>System default</option>{outs.map(d => <option key={d.deviceId}>{d.label || 'Speaker'}</option>)}</select></div></div>
    {!perm && <a href="#" onClick={e => { e.preventDefault(); getDevs(); }} style={{ fontSize: 12 }}>Enable microphone access to see your real device names</a>}
    <label>Ringtone</label><div className="row"><select style={{ flex: 1 }} value={u.ringtone} onChange={e => save({ ringtone: e.target.value })}><option value="classic">Classic</option><option value="digital">Digital</option><option value="marimba">Marimba</option><option value="silent">Silent</option></select><button className="btn" onClick={() => ringTone(u.ringtone)} aria-label="Play ringtone">▶</button></div>
    <div className="mt"><Switch label="Auto-answer inbound calls" hint="Picks up incoming calls after a short delay" on={!!u.auto_answer} set={v => save({ auto_answer: v })} /><Switch label="Show recordings by default" hint="Recordings are always kept for compliance" on={!!u.show_recordings} set={v => save({ show_recordings: v })} /></div></div>;
}
