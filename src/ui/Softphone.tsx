import React, { useEffect, useRef, useState } from 'react';
import { api, fmtDur, fmtTime } from './api';
import { useApp } from './ctx';
import { useLoad } from './ui';

type Call = { id: number; to: string; name?: string; from?: string; dir: 'outbound' | 'inbound'; ctx?: any };
const BEEP: Record<string, number[]> = { classic: [440, 480], digital: [880, 660], marimba: [523, 659], silent: [] };
export function ringTone(name: string) {
  const f = BEEP[name] || BEEP.classic; if (!f.length) return;
  const ac = new (window.AudioContext || (window as any).webkitAudioContext)(); f.forEach((hz, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = hz; g.gain.value = 0.08; o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + i * 0.25); o.stop(ac.currentTime + i * 0.25 + 0.2); });
}

export default function Softphone() {
  const { me, toast } = useApp(); const [open, setOpen] = useState(false); const [tab, setTab] = useState<'keypad' | 'team' | 'recent'>('keypad');
  const [num, setNum] = useState(''); const [fromId, setFromId] = useState<number | ''>(''); const [state, setState] = useState<'idle' | 'ringing' | 'incoming' | 'connected' | 'wrap'>('idle');
  const [call, setCall] = useState<Call | null>(null); const [secs, setSecs] = useState(0); const [block, setBlock] = useState(''); const [notice, setNotice] = useState('');
  const [dispo, setDispo] = useState(''); const [notes, setNotes] = useState(''); const [room, setRoom] = useState<any>(null); const [roomOn, setRoomOn] = useState(false);
  const cfg = useLoad(() => api('/config'), []); const recent = useLoad(() => api('/calls?per=10'), [state]); const team = useLoad(() => api('/users').catch(() => []), [tab]);
  const timer = useRef<any>(); const ring = useRef<any>(); const answered = useRef(false); const device = useRef<any>(); const conn = useRef<any>();
  useEffect(() => { if (cfg.data && fromId === '') setFromId(cfg.data.numbers[0]?.id || ''); }, [cfg.data]);
  useEffect(() => () => { clearInterval(timer.current); clearTimeout(ring.current); }, []);

  const start = async (d: { to: string; lead_id?: number; contact_name?: string; campaign_id?: number; campaign_contact_id?: number; call_type?: string }) => {
    if (state !== 'idle') { toast('Finish the current call first', true); return; }
    setOpen(true); setTab('keypad'); setNum(d.to); setBlock(''); setNotice('');
    try {
      const r = await api('/calls/dial', { body: { ...d, number_id: fromId || undefined } });
      if (!r.ok) { setBlock(r.reason); toast(r.reason, true); return; }
      setCall({ id: r.id, to: d.to, name: d.contact_name, from: r.from, dir: 'outbound', ctx: d }); setNotice(r.notice || ''); setState('ringing'); answered.current = false;
      if (me.twilio) { await realCall(d.to); } else ring.current = setTimeout(() => connect(), 2500);
    } catch (e: any) { toast(e.message, true); }
  };
  const realCall = async (to: string) => {
    try {
      const t = await api('/twilio/token', { body: {} }); const { Device } = await import('@twilio/voice-sdk');
      if (device.current) device.current.destroy();
      const dv = new Device(t.token, { codecPreferences: ['opus', 'pcmu'] as any, closeProtection: true }); device.current = dv;
      const cn = await dv.connect({ params: { To: to } }); conn.current = cn;
      cn.on('accept', () => connect());
      cn.on('disconnect', () => { conn.current = null; clearInterval(timer.current); setState(s => (s === 'ringing' || s === 'connected') ? 'wrap' : s); });
      cn.on('cancel', () => { conn.current = null; setState('wrap'); });
      cn.on('error', (e: any) => { toast('Call error: ' + (e?.message || e?.code), true); conn.current = null; setState('wrap'); });
    } catch (e: any) { toast('Could not place call: ' + (e?.message || e), true); setState('wrap'); }
  };
  const startRef = useRef(start); startRef.current = start;
  useEffect(() => { const h = (e: any) => startRef.current(e.detail); window.addEventListener('softphone:dial', h); return () => window.removeEventListener('softphone:dial', h); }, []);
  const connect = () => { answered.current = true; setSecs(0); setState('connected'); clearInterval(timer.current); timer.current = setInterval(() => setSecs(s => s + 1), 1000); };
  const hangup = () => { clearTimeout(ring.current); clearInterval(timer.current); try { conn.current?.disconnect(); device.current?.disconnectAll(); } catch {} setState('wrap'); };
  const finish = async (status: string) => {
    if (!call) return;
    try { await api(`/calls/${call.id}/end`, { body: { status, talk_seconds: status === 'completed' ? secs : 0, disposition: dispo || null, notes, disconnected_by: 'agent' } }); } catch (e: any) { toast(e.message, true); }
    const ctx = call.ctx; setState('idle'); setCall(null); setDispo(''); setNotes(''); setSecs(0); setNotice(''); window.dispatchEvent(new CustomEvent('softphone:ended', { detail: ctx }));
  };
  const simInbound = async (missed = false) => {
    try { const r = await api('/calls/simulate-inbound', { body: { missed } }); if (missed) { toast('Missed call logged'); return; } setOpen(true); setCall({ id: r.id, to: r.from, name: r.name || undefined, dir: 'inbound' }); setState('incoming'); ringTone(me.user.ringtone);
      if (me.user.auto_answer) setTimeout(() => connect(), 1500); } catch (e: any) { toast(e.message, true); }
  };
  useEffect(() => { const h = () => simInbound(false); window.addEventListener('softphone:sim-inbound', h); return () => window.removeEventListener('softphone:sim-inbound', h); });
  const decline = async () => { if (call) await api(`/calls/${call.id}/end`, { body: { status: 'missed' } }).catch(() => {}); setState('idle'); setCall(null); };
  const joinRoom = async () => {
    if (!me.livekit) { toast('Add LiveKit keys to enable voice rooms', true); return; }
    try { const t = await api('/livekit/token', { body: { room: 'team-room' } }); const { Room, RoomEvent, Track } = await import('livekit-client'); const r = new Room({ audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const play = (tr: any) => { if (tr.kind === Track.Kind.Audio) { const el = tr.attach() as HTMLMediaElement; el.setAttribute('data-lk', '1'); document.body.appendChild(el); el.play?.().catch(() => {}); } };
      r.on(RoomEvent.TrackSubscribed, (tr: any) => play(tr));
      r.on(RoomEvent.TrackUnsubscribed, (tr: any) => { tr.detach().forEach((e: Element) => e.remove()); });
      r.on(RoomEvent.AudioPlaybackStatusChanged, () => { if (!r.canPlaybackAudio) r.startAudio().catch(() => {}); });
      r.on(RoomEvent.ParticipantConnected, (pt: any) => toast(pt.name + ' joined the room'));
      await r.connect(t.url, t.token); await r.startAudio();
      r.remoteParticipants.forEach((pt: any) => pt.trackPublications.forEach((pub: any) => { if (pub.track) play(pub.track); }));
      await r.localParticipant.setMicrophoneEnabled(true); setRoom(r); setRoomOn(true); toast(`Joined team voice room (${r.remoteParticipants.size} already inside)`); } catch (e: any) { toast('Could not join: ' + e.message, true); }
  };
  const leaveRoom = async () => { await room?.disconnect(); document.querySelectorAll('audio[data-lk]').forEach(e => e.remove()); setRoom(null); setRoomOn(false); };
  const press = (k: string) => setNum(n => (n + k).slice(0, 18));
  const busy = state !== 'idle';

  return <>
    <button className={'sp-btn' + (state === 'incoming' ? ' ring' : '')} onClick={() => setOpen(o => !o)} aria-label="Open softphone">📞</button>
    {open && <div className="phone" role="dialog" aria-label="Softphone">
      <div className="hd"><b>Softphone</b><span className="sp" style={{ flex: 1 }} /><span className="chip" style={{ borderColor: '#2dd4bf55', color: '#9be8da' }}><span className="dot available" />{me.twilio ? 'Live calls on' : me.livekit ? 'LiveKit ready' : 'Simulated lines'}</span><button className="btn sm" style={{ background: 'none', color: '#fff', borderColor: '#fff3' }} onClick={() => setOpen(false)}>–</button></div>
      <div className="bd">
        {state === 'idle' && <>
          <div className="tabs">{(['keypad', 'team', 'recent'] as const).map(x => <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{x[0].toUpperCase() + x.slice(1)}</button>)}</div>
          {tab === 'keypad' && <>
            <label style={{ marginTop: 0 }}>From</label>
            <select value={fromId} onChange={e => setFromId(Number(e.target.value))}>{cfg.data?.numbers.map((n: any) => <option key={n.id} value={n.id}>{n.label || n.type} · {n.number}</option>)}</select>
            <label>Number</label><input value={num} onChange={e => setNum(e.target.value)} placeholder="+971 50 123 4567" inputMode="tel" aria-label="Number to call" />
            {block && <div className="blk">Blocked: {block}</div>}
            <div className="keys">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map(k => <button key={k} onClick={() => press(k)}>{k}</button>)}</div>
            <div className="row"><button className="btn pri" style={{ flex: 1, justifyContent: 'center' }} disabled={!num} onClick={() => start({ to: num })}>Call</button><button className="btn" onClick={() => setNum(n => n.slice(0, -1))} aria-label="Backspace">⌫</button></div>
            <div className="row mt"><button className="btn sm" onClick={() => simInbound(false)}>Simulate inbound</button><button className="btn sm" onClick={() => simInbound(true)}>Simulate missed</button></div>
          </>}
          {tab === 'team' && <>
            <div className="row" style={{ marginBottom: 8 }}><b>Team voice room</b><span className="sp" />{roomOn ? <button className="btn sm bad" onClick={leaveRoom}>Leave</button> : <button className="btn sm pri" onClick={joinRoom}>Join</button>}</div>
            {!me.livekit && <div className="notice">Voice rooms use LiveKit. Add LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET to turn them on.</div>}
            {(team.data || []).filter((u: any) => u.id !== me.user.id).slice(0, 8).map((u: any) => <div key={u.id} className="row" style={{ padding: '4px 0' }}><span className={'dot ' + u.presence} /><span>{u.name}</span><span className="sp" /><span className="mute">ext {u.extension}</span></div>)}
            {!(team.data || []).length && <div className="mute">Team list is visible to managers.</div>}
          </>}
          {tab === 'recent' && (recent.data?.rows.length ? recent.data.rows.map((r: any) => <div key={r.id} className="row" style={{ padding: '5px 0' }}><div><div>{r.contact_name || r.party}</div><div className="mute" style={{ fontSize: 12 }}>{r.direction} · {fmtTime(r.started_at, me.user.timezone)} · {r.status}</div></div><span className="sp" /><button className="btn sm" onClick={() => start({ to: r.party, contact_name: r.contact_name })}>Call</button></div>) : <div className="mute">No calls yet</div>)}
        </>}
        {state === 'incoming' && call && <div className="callbig"><div className="mute">Incoming call</div><div className="n">{call.name || call.to}</div>{call.name && <div className="mute">{call.to}</div>}<div className="row mt" style={{ justifyContent: 'center' }}><button className="btn pri" onClick={connect}>Answer</button><button className="btn bad" onClick={decline}>Decline</button></div></div>}
        {(state === 'ringing' || state === 'connected') && call && <div className="callbig">
          <div className="mute">{state === 'ringing' ? 'Calling…' : call.dir === 'inbound' ? 'Inbound call' : 'Connected'}</div><div className="n">{call.name || call.to}</div>{call.name && <div className="mute">{call.to}</div>}
          <div className="t">{state === 'connected' ? fmtDur(secs) : '···'}</div>
          {notice && <div className="notice">{notice}</div>}{!me.twilio && <div className="mute" style={{ fontSize: 11 }}>Simulated call: no carrier connected</div>}
          <button className="btn bad mt" onClick={hangup}>Hang up</button></div>}
        {state === 'wrap' && call && <div>
          <b>Wrap up</b><div className="mute">{call.name || call.to} · {answered.current ? fmtDur(secs) : 'not answered'}</div>
          <label>Outcome</label><select value={dispo} onChange={e => setDispo(e.target.value)}><option value="">Select…</option>{cfg.data?.dispositions.map((d: any) => <option key={d.id}>{d.name}</option>)}</select>
          <label>Notes</label><textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} />
          <div className="row mt"><button className="btn pri" onClick={() => finish(answered.current ? 'completed' : 'missed')}>Save</button></div></div>}
      </div></div>}
  </>;
}
