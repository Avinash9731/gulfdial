export type Env = {
  DB: D1Database; FILES?: R2Bucket; ASSETS?: Fetcher; COMPLIANCE_TZ: string; TWILIO_ACCOUNT_SID?: string; TWILIO_API_KEY_SID?: string; TWILIO_API_KEY_SECRET?: string; TWILIO_TWIML_APP_SID?: string; TWILIO_AUTH_TOKEN?: string; TWILIO_CALLER_ID?: string;
  LIVEKIT_URL?: string; LIVEKIT_API_KEY?: string; LIVEKIT_API_SECRET?: string;
};

const enc = new TextEncoder();
const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (const x of a) s += String.fromCharCode(x); return btoa(s);
};
const b64url = (s: string) => s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function hashPassword(pw: string, saltB64?: string) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return `${b64(salt)}$${b64(bits)}`;
}
export async function verifyPassword(pw: string, stored: string) {
  const [salt] = stored.split('$');
  const h = await hashPassword(pw, salt);
  if (h.length !== stored.length) return false;
  let d = 0; for (let i = 0; i < h.length; i++) d |= h.charCodeAt(i) ^ stored.charCodeAt(i);
  return d === 0;
}
export const token = (n = 32) => b64url(b64(crypto.getRandomValues(new Uint8Array(n))));

export async function signJwt(payload: Record<string, unknown>, secret: string, extraHead: Record<string, unknown> = {}) {
  const head = b64url(btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT', ...extraHead })));
  const body = b64url(btoa(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(b64(sig))}`;
}

export const normPhone = (p: string) => {
  let s = (p || '').replace(/[^\d+]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (/^0\d{8,9}$/.test(s)) s = '+971' + s.slice(1);
  if (/^\d{9}$/.test(s)) s = '+971' + s;
  if (/^[6-9]\d{9}$/.test(s)) s = '+91' + s;
  if (/^(971|91)\d+/.test(s) && !s.startsWith('+')) s = '+' + s;
  return s;
};

export const csvEscape = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur.replace(/\r$/, '')); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

// Twilio webhook signature: base64(HMAC-SHA1(authToken, url + sorted key+value pairs))
export async function twilioSignatureOk(authToken: string, url: string, params: Record<string, string>, header: string | undefined) {
  if (!header) return false;
  const data = url + Object.keys(params).sort().map(k => k + params[k]).join('');
  const key = await crypto.subtle.importKey('raw', enc.encode(authToken), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  let bin = ''; new Uint8Array(sig).forEach(x => bin += String.fromCharCode(x));
  return btoa(bin) === header;
}
export const xmlEsc = (v: string) => v.replace(/[<>&"']/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[ch] as string));
