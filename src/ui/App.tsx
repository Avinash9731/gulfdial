import React, { useEffect, useState, useCallback } from 'react';
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api, fmtDate } from './api';
import { Ctx, Me, useApp, useToastState } from './ctx';
import { t, setLang } from './i18n';
import { Avatar } from './ui';
import Softphone from './Softphone';
import Dashboard from './pages/Dashboard';
import Calls from './pages/Calls';
import Leads from './pages/Leads';
import { Campaigns, MyCampaigns } from './pages/Campaigns';
import CalendarPage from './pages/Calendar';
import { Numbers, TeamPage } from './pages/Admin';
import Compliance from './pages/Compliance';
import Settings from './pages/Settings';

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/auth/login', { body: { email, password: pw } }); onDone(); } catch (x: any) { setErr(x.message); } setBusy(false); };
  const demo = async (em: string) => { setEmail(em); setPw('Demo@12345'); };
  return <div className="login"><div className="hero"><div className="logo"><i>☎</i>GulfDial</div><h1>One platform for every <b>conversation</b>.</h1>
    <ul><li>Browser softphone with UAE calling rules built in</li><li>Do Not Call checks, 9am to 6pm window, recording notice</li><li>Progressive and predictive dialers</li><li>Lead CRM, campaigns, tasks and live team status</li><li>English and Arabic (right-to-left)</li></ul></div>
    <div className="box"><form className="form" onSubmit={go}><h2 style={{ fontSize: 22 }}>Welcome back</h2><div className="mute" style={{ color: '#8aa39d' }}>Sign in to your workspace</div>
      <label htmlFor="em">Email</label><input id="em" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" />
      <label htmlFor="pw">Password</label><input id="pw" type="password" required value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" />
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn pri" style={{ width: '100%', justifyContent: 'center', marginTop: 16 }} disabled={busy}>{busy ? 'Signing in…' : t('Sign in')}</button>
      <div style={{ marginTop: 16, fontSize: 12, color: '#8aa39d' }}>Demo accounts (password Demo@12345):
        <div className="row" style={{ marginTop: 6 }}>{[['Agent', 'agent@demo.test'], ['Admin', 'admin@demo.test'], ['Manager', 'manager@demo.test'], ['Agency', 'owner@gulfdial.test']].map(([n, e]) => <button type="button" key={e} className="btn sm" style={{ background: 'none', color: '#fff', borderColor: '#2a4a44' }} onClick={() => demo(e)}>{n}</button>)}</div></div>
    </form></div></div>;
}

function Shell({ me, refresh }: { me: Me; refresh: () => Promise<void> }) {
  const { toast } = useApp(); const nav = useNavigate(); const u = me.user; const admin = u.role === 'admin' || u.role === 'super_admin'; const mgr = admin || u.role === 'manager';
  const [menu, setMenu] = useState<'' | 'notif' | 'user' | 'status'>(''); const [notifs, setNotifs] = useState<any[]>([]); const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark'); const [breaks, setBreaks] = useState<any[]>([]);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; localStorage.setItem('theme', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(() => { const id = setInterval(() => api('/auth/heartbeat', { body: {} }).catch(() => {}), 30000); return () => clearInterval(id); }, []);
  useEffect(() => { api('/config').then(c => setBreaks(c.breaks)).catch(() => {}); }, []);
  const openNotif = async () => { setMenu(menu === 'notif' ? '' : 'notif'); if (menu !== 'notif') { setNotifs(await api('/notifications')); await api('/notifications/read-all', { body: {} }); refresh(); } };
  const setPresence = async (p: string, reason?: string) => { await api('/auth/heartbeat', { body: { presence: p, break_reason: reason } }); setMenu(''); await refresh(); toast(p === 'break' ? `On break: ${reason}` : 'You are available'); };
  const logout = async () => { await api('/auth/logout', { body: {} }); window.location.href = '/'; };
  const L = ({ to, label, icon }: { to: string; label: string; icon: string }) => <NavLink to={to} end={to === '/'}><span aria-hidden>{icon}</span>{t(label)}</NavLink>;
  const inWindow = Number(me.uae.slice(0, 2)) >= 9 && Number(me.uae.slice(0, 2)) < 18;
  return <div className="app" onClick={e => { if (!(e.target as HTMLElement).closest('.rel')) setMenu(''); }}>
    <aside className="side"><div className="logo"><i>☎</i>GulfDial</div><nav className="nav">
      <div className="nav-h">{t('Workspace')}</div><L to="/" label="Dashboard" icon="▦" />
      <div className="nav-h">{t('Telephony')}</div><L to="/calls" label="Call management" icon="☎" /><L to="/leads" label="Leads" icon="◎" />
      <div className="nav-h">{t('Engagement')}</div>{u.role === 'agent' ? <L to="/my-campaigns" label="My campaigns" icon="➤" /> : <L to="/campaigns" label="Campaigns" icon="➤" />}<L to="/calendar" label="Calendar" icon="▣" />
      {mgr && <><div className="nav-h">{t('Admin')}</div><L to="/team" label="Team" icon="☺" /><L to="/numbers" label="Numbers" icon="#" /><L to="/compliance" label="Compliance" icon="✓" />{u.role !== 'agent' && <L to="/my-campaigns" label="My campaigns" icon="➤" />}</>}
      <div className="nav-h">{t('Account')}</div><L to="/settings" label="Settings" icon="⚙" /></nav></aside>
    <div className="main"><header className="top">
      <span className={'pill ' + (inWindow ? 'ok' : 'warn')} title="UAE calling window is 9am to 6pm">UAE {me.uae} · {inWindow ? 'calling window open' : 'outside calling window'}</span><span className="sp" />
      <div className="rel"><button className="btn sm" onClick={() => setMenu(menu === 'status' ? '' : 'status')}><span className={'dot ' + u.presence} />{u.presence === 'break' ? `Break: ${u.break_reason || ''}` : t(u.presence[0].toUpperCase() + u.presence.slice(1))} ▾</button>
        {menu === 'status' && <div className="menu"><button className="it" onClick={() => setPresence('available')}>{t('Available')}</button>{breaks.map(b => <button key={b.id} className="it" onClick={() => setPresence('break', b.name)}>{t('Break')}: {b.name}</button>)}</div>}</div>
      <button className="btn sm" onClick={() => setDark(!dark)} aria-label="Toggle dark mode">{dark ? '☀' : '☾'}</button>
      <div className="rel"><button className="btn sm" onClick={openNotif} aria-label="Notifications">🔔{me.unread > 0 && <span className="badge">{me.unread}</span>}</button>
        {menu === 'notif' && <div className="menu" style={{ width: 320 }}>{notifs.length ? notifs.map(n => <div key={n.id} className="it" style={{ cursor: 'default' }}><div>{n.body}</div><div className="mute" style={{ fontSize: 11 }}>{fmtDate(n.created_at, u.timezone)}</div></div>) : <div className="empty">Nothing new</div>}</div>}</div>
      <div className="rel"><button className="btn sm" onClick={() => setMenu(menu === 'user' ? '' : 'user')}><Avatar name={u.name} color={u.avatar_color} />{u.name}</button>
        {menu === 'user' && <div className="menu"><div className="it" style={{ cursor: 'default' }}><b>{u.name}</b><div className="mute">{u.email} · {u.role.replace('_', ' ')}</div><div className="mute">Ext {u.extension} · {me.org.name}</div></div><button className="it" onClick={() => nav('/settings')}>{t('Settings')}</button><button className="it" onClick={logout}>{t('Sign out')}</button></div>}</div>
    </header>
      <main className="page"><Routes>
        <Route path="/" element={<Dashboard />} /><Route path="/calls" element={<Calls />} /><Route path="/leads" element={<Leads />} />
        <Route path="/campaigns" element={mgr ? <Campaigns /> : <Navigate to="/my-campaigns" />} /><Route path="/my-campaigns" element={<MyCampaigns />} /><Route path="/calendar" element={<CalendarPage />} />
        <Route path="/team" element={mgr ? <TeamPage /> : <Navigate to="/" />} /><Route path="/numbers" element={admin ? <Numbers /> : <Navigate to="/" />} /><Route path="/compliance" element={mgr ? <Compliance /> : <Navigate to="/" />} />
        <Route path="/settings" element={<Settings />} /><Route path="*" element={<Navigate to="/" />} /></Routes></main></div>
    <Softphone /></div>;
}

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined); const { msg, toast } = useToastState();
  const refresh = useCallback(async () => { try { const m = await api<Me>('/auth/me'); setLang(m.user.lang || 'en'); setMe(m); } catch { setMe(null); } }, []);
  useEffect(() => { refresh(); const h = () => setMe(null); window.addEventListener('auth:expired', h); return () => window.removeEventListener('auth:expired', h); }, [refresh]);
  useEffect(() => { document.documentElement.dataset.theme = localStorage.getItem('theme') === 'dark' ? 'dark' : 'light'; }, []);
  if (me === undefined) return <div className="empty">Loading…</div>;
  return <>{me ? <Ctx.Provider value={{ me, refresh, toast }}><Shell me={me} refresh={refresh} /></Ctx.Provider> : <Login onDone={refresh} />}{msg && <div className={'toast' + (msg.err ? ' err' : '')} role="status">{msg.m}</div>}</>;
}
