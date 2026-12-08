import React, { useEffect, useState, useCallback } from 'react';

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: any; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return <div className="modal-b" onMouseDown={e => e.target === e.currentTarget && onClose()}><div className="modal" style={wide ? { width: 'min(760px,100%)' } : undefined}><div className="row"><h2>{title}</h2><span className="sp" /><button className="btn sm" onClick={onClose} aria-label="Close">✕</button></div>{children}</div></div>;
}
export function useLoad<T>(fn: () => Promise<T>, deps: any[]) {
  const [data, setData] = useState<T | null>(null); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const run = useCallback(() => { setLoading(true); fn().then(d => { setData(d); setErr(''); }).catch(e => setErr(e.message)).finally(() => setLoading(false)); }, deps);
  useEffect(run, [run]);
  return { data, err, loading, reload: run, setData };
}
export const Pill = ({ s }: { s: string }) => {
  const c = s === 'completed' ? 'ok' : s === 'missed' || s === 'failed' || s === 'blocked' ? 'bad' : s === 'voicemail' || s === 'in_progress' ? 'warn' : 'gray';
  return <span className={'pill ' + c}>{s.replace('_', ' ')}</span>;
};
export function Delta({ cur, prev, invert }: { cur: number; prev: number; invert?: boolean }) {
  if (!prev && !cur) return <span className="d mute">no change</span>;
  const pct = prev ? Math.round(((cur - prev) / prev) * 100) : 100; const good = invert ? pct <= 0 : pct >= 0;
  return <span className={'d ' + (good ? 'up' : 'down')}>{pct >= 0 ? '▲' : '▼'} {Math.abs(pct)}% vs previous</span>;
}
export function Kpi({ label, value, cur, prev }: { label: string; value: string | number; cur?: number; prev?: number }) {
  return <div className="card kpi"><div className="l">{label}</div><div className="v">{value}</div>{cur !== undefined && <Delta cur={cur} prev={prev || 0} />}</div>;
}
export function AreaChart({ data, height = 180 }: { data: { label: string; inbound: number; outbound: number }[]; height?: number }) {
  const W = 640, P = 26; const max = Math.max(3, ...data.map(d => d.inbound + d.outbound)); const x = (i: number) => P + (i * (W - P * 2)) / Math.max(1, data.length - 1); const y = (v: number) => height - 22 - (v / max) * (height - 40);
  const line = (k: 'inbound' | 'outbound') => data.map((d, i) => `${x(i)},${y(d[k])}`).join(' ');
  const area = (k: 'inbound' | 'outbound') => `${x(0)},${height - 22} ${line(k)} ${x(data.length - 1)},${height - 22}`;
  const step = Math.ceil(data.length / 8);
  return <svg viewBox={`0 0 ${W} ${height}`} width="100%" role="img" aria-label="Call volume chart">
    {[0, 0.5, 1].map(f => <line key={f} x1={P} x2={W - P} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" />)}
    <polygon points={area('outbound')} fill="#0f9d8a" opacity=".15" /><polyline points={line('outbound')} fill="none" stroke="#0f9d8a" strokeWidth="2" />
    <polygon points={area('inbound')} fill="#6366f1" opacity=".12" /><polyline points={line('inbound')} fill="none" stroke="#6366f1" strokeWidth="2" />
    {data.map((d, i) => i % step === 0 && <text key={i} x={x(i)} y={height - 6} fontSize="10" textAnchor="middle" fill="var(--mute)">{d.label}</text>)}
    <text x={P} y={12} fontSize="10" fill="var(--mute)">peak {max}</text>
  </svg>;
}
export const Switch = ({ label, hint, on, set }: { label: string; hint?: string; on: boolean; set: (v: boolean) => void }) =>
  <div className="switch"><div><div>{label}</div>{hint && <div className="mute" style={{ fontSize: 12 }}>{hint}</div>}</div>
    <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} style={{ width: 20, height: 20 }} aria-label={label} /></div>;
export const Empty = ({ children }: { children: any }) => <div className="empty">{children}</div>;
export const Avatar = ({ name, color }: { name: string; color?: string }) => <span style={{ background: color || '#0f9d8a', color: '#fff', width: 30, height: 30, borderRadius: '50%', display: 'inline-grid', placeItems: 'center', fontSize: 13, fontWeight: 600 }}>{name?.[0]?.toUpperCase()}</span>;
export const dial = (d: { to: string; lead_id?: number; contact_name?: string; campaign_id?: number; campaign_contact_id?: number; call_type?: string }) => window.dispatchEvent(new CustomEvent('softphone:dial', { detail: d }));
