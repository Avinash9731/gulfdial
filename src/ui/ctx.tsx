import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
export type Me = { user: any; org: any; unread: number; livekit: boolean; twilio: boolean; uae: string };
export const Ctx = createContext<{ me: Me; refresh: () => Promise<void>; toast: (m: string, err?: boolean) => void }>(null as any);
export const useApp = () => useContext(Ctx);
export function useToastState() {
  const [msg, setMsg] = useState<{ m: string; err: boolean } | null>(null); const tm = useRef<any>();
  const toast = useCallback((m: string, err = false) => { setMsg({ m, err }); clearTimeout(tm.current); tm.current = setTimeout(() => setMsg(null), 3200); }, []);
  return { msg, toast };
}
