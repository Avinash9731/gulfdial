export class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }
export async function api<T = any>(path: string, o: { method?: string; body?: any; text?: string } = {}): Promise<T> {
  const res = await fetch('/api' + path, {
    method: o.method || (o.body !== undefined || o.text !== undefined ? 'POST' : 'GET'), credentials: 'same-origin',
    headers: o.text !== undefined ? { 'content-type': 'text/csv' } : o.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: o.text !== undefined ? o.text : o.body !== undefined ? JSON.stringify(o.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status === 401 && !path.startsWith('/auth/login')) window.dispatchEvent(new Event('auth:expired')); throw new ApiError((data as any).error || 'Something went wrong', res.status); }
  return data as T;
}
export const qs = (o: Record<string, any>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '' && v !== null) p.set(k, String(v)); const s = p.toString(); return s ? '?' + s : ''; };
export const fmtDur = (s: number) => { s = Math.round(s || 0); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };
export const fmtDate = (iso: string | null, tz = 'Asia/Dubai') => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—';
export const fmtTime = (iso: string, tz = 'Asia/Dubai') => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
