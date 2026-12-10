import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, must } from './lib/supabase';
import { WEEKLY_OFF_DEFAULT } from './lib/util';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [session, setSession] = useState(undefined); // undefined = still loading
  const [recovery, setRecovery] = useState(false);
  const [ref, setRef] = useState(null); // reference data
  const [loadError, setLoadError] = useState('');
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const uid = session?.user?.id;

  const reload = useCallback(async () => {
    if (!uid) { setRef(null); return; }
    try {
      const [people, types, holidays, settings] = await Promise.all([
        supabase.from('profiles').select('*').order('full_name').then(must),
        supabase.from('leave_types').select('*').order('sort_order').order('name').then(must),
        supabase.from('holidays').select('*').order('date').then(must),
        supabase.from('settings').select('*').eq('id', 1).maybeSingle().then(must),
      ]);
      setRef({ people, types, holidays, settings: settings || { weekly_off: WEEKLY_OFF_DEFAULT, company_name: 'TRUEHOCH Technologies' } });
      setLoadError('');
    } catch (e) {
      setLoadError(e.message);
    }
  }, [uid]);

  useEffect(() => { reload(); }, [reload]);

  const toast = useCallback((msg, type = 'ok') => {
    const id = Math.random();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), type === 'err' ? 6000 : 3500);
  }, []);

  const value = useMemo(() => {
    const people = ref?.people || [];
    const me = people.find(p => p.id === uid) || null;
    const byId = Object.fromEntries(people.map(p => [p.id, p]));
    const types = ref?.types || [];
    return {
      session, uid, me, recovery, setRecovery, loadError, reload, toast,
      ready: !!ref,
      people, byId,
      activePeople: people.filter(p => p.is_active),
      allTypes: types,
      types: types.filter(t => t.active),
      typeById: Object.fromEntries(types.map(t => [t.id, t])),
      holidays: ref?.holidays || [],
      settings: ref?.settings || {},
      weeklyOff: ref?.settings?.weekly_off || WEEKLY_OFF_DEFAULT,
      isHR: me?.role === 'hr',
      isManager: !!me && people.some(p => p.manager_id === me.id && p.is_active),
      reports: me ? people.filter(p => p.manager_id === me.id) : [],
    };
  }, [session, uid, ref, recovery, loadError, reload, toast]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts">
        {toasts.map(t => <div key={t.id} className={`toast ${t.type}`}>{t.msg}</div>)}
      </div>
    </Ctx.Provider>
  );
}
