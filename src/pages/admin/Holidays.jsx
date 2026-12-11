import { useState } from 'react';
import { useApp } from '../../AppContext';
import { supabase } from '../../lib/supabase';
import { downloadExcel, readSheet } from '../../lib/excel';
import { Empty } from '../../components/ui';
import { DAY_NAMES, dow, fmt, todayISO } from '../../lib/util';

export default function Holidays() {
  const { holidays, weeklyOff, reload, toast } = useApp();
  const t0 = todayISO();
  const [cur, setCur] = useState({ y: +t0.slice(0, 4), m: +t0.slice(5, 7) - 1 });
  const year = cur.y;
  const go = delta => setCur(c => { const x = c.y * 12 + c.m + delta; return { y: Math.floor(x / 12), m: x % 12 }; });
  const [d, setD] = useState('');
  const [n, setN] = useState('');
  const hmap = new Map(holidays.map(x => [x.date, x.name]));
  const list = holidays.filter(x => x.date.startsWith(String(year)));

  async function add(e) {
    e.preventDefault();
    if (!d || !n.trim()) return toast('Enter date and holiday name', 'err');
    const { error } = await supabase.from('holidays').upsert({ date: d, name: n.trim() });
    if (error) return toast(error.message, 'err');
    setD(''); setN(''); await reload(); toast('Holiday saved');
  }
  async function del(h) {
    if (!confirm(`Remove ${h.name} (${fmt(h.date)})?`)) return;
    const { error } = await supabase.from('holidays').delete().eq('date', h.date);
    if (error) return toast(error.message, 'err');
    await reload();
  }
  async function importFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await readSheet(file);
      const up = rows.map(r => {
        const keys = Object.keys(r);
        const dk = keys.find(k => /date/i.test(k)), nk = keys.find(k => /name|holiday|occasion/i.test(k));
        let ds = String(r[dk] || '').trim();
        const m = ds.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
        if (m) ds = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
        return { date: ds.slice(0, 10), name: String(r[nk] || '').trim() };
      }).filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.name);
      if (!up.length) throw new Error('No valid rows. Use columns "date" (YYYY-MM-DD or DD/MM/YYYY) and "name".');
      const { error } = await supabase.from('holidays').upsert(up);
      if (error) throw new Error(error.message);
      await reload(); toast(`${up.length} holiday(s) imported`);
    } catch (e2) { toast(e2.message, 'err'); }
    e.target.value = '';
  }

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const iso = (m, day) => `${year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return (
    <>
      <div className="card sec">
        <div className="sec-h">
          <h3>Holiday calendar</h3>
          <div className="row">
            <button className="b-ln b-sm" onClick={() => setCur({ y: +t0.slice(0, 4), m: +t0.slice(5, 7) - 1 })}>Today</button>
            <button className="b-ln b-sm" onClick={() => downloadExcel(`Holidays-${year}`, [{ name: 'Holidays', rows: list.map(x => ({ date: x.date, day: DAY_NAMES[dow(x.date)], name: x.name })) }])}>⬇ Excel {year}</button>
          </div>
        </div>
        <div className="mnav">
          <button className="b-ln" onClick={() => go(-1)} aria-label="Previous month">‹</button>
          <b>{MONTHS[cur.m]} {cur.y}</b>
          <button className="b-ln" onClick={() => go(1)} aria-label="Next month">›</button>
        </div>
        <div className="yr one">
          {[MONTHS[cur.m]].map(mn => {
            const m = cur.m;
            const first = new Date(Date.UTC(year, m, 1)).getUTCDay();
            const n = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
            const mh = list.filter(x => +x.date.slice(5, 7) === m + 1);
            return (
              <div className="ym" key={mn}>
                                <div className="grid7">
                  {DAY_NAMES.map(x => <u key={x}>{x.slice(0, 2)}</u>)}
                  {Array.from({ length: first }, (_, i) => <span key={'e' + i} />)}
                  {Array.from({ length: n }, (_, i) => {
                    const k = iso(m, i + 1), name = hmap.get(k), off = weeklyOff.includes(dow(k));
                    return <button type="button" key={k} className={'yd ' + [name ? 'h' : off ? 'off' : '', d === k ? 'sel' : '', k === todayISO() ? 'today' : ''].join(' ')}
                      title={name || (off ? 'Weekly off' : 'Click to add a holiday')} onClick={() => { setD(k); setN(name || ''); }}>{i + 1}</button>;
                  })}
                </div>
                <div className="ym-l">{mh.length ? mh.map(x => <div key={x.date}><b>{+x.date.slice(8)}</b> {x.name}</div>) : <span className="sm">No holidays</span>}</div>
              </div>
            );
          })}
        </div>
        <div className="legend"><span><i style={{ background: '#dc2626' }} />Holiday</span><span><i style={{ background: '#dc262640' }} />Weekly off</span><span>Click a date to add or edit a holiday</span></div>
      </div>

      <div className="two">
        <div className="card">
          <div className="sec-h"><h3>Holiday list · {year}</h3></div>
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Day</th><th>Holiday</th><th></th></tr></thead>
            <tbody>
              {list.map(x => (
                <tr key={x.date} style={x.date < todayISO() ? { opacity: .6 } : null}>
                  <td>{fmt(x.date)}</td><td>{DAY_NAMES[dow(x.date)]}{weeklyOff.includes(dow(x.date)) && <span className="sm"> (weekly off)</span>}</td><td><b>{x.name}</b></td>
                  <td><button className="b-ln b-sm" onClick={() => del(x)}>Remove</button></td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={4}><Empty>No holidays in {year}. Upload a file or add one.</Empty></td></tr>}
            </tbody>
          </table></div>
          <div className="tfoot">{list.length} holiday(s)</div>
        </div>
        <div>
          <form className="card sec" onSubmit={add}>
            <h3>Add holiday</h3>
            <div className="field"><label>Date</label><input type="date" value={d} onChange={e => setD(e.target.value)} /></div>
            <div className="field"><label>Holiday name</label><input value={n} onChange={e => setN(e.target.value)} placeholder="e.g. Pongal" /></div>
            <button className="b-gr">Save holiday</button>
            <p className="sm">Holidays and weekly offs ({weeklyOff.map(x => DAY_NAMES[x]).join(' & ')}) are not counted when employees apply for leave. Changing holidays does not recalculate requests that were already submitted.</p>
          </form>
          <div className="card sec">
            <h3>Upload holiday list</h3>
            <p className="sm">Upload an Excel/CSV with columns <b>date</b> and <b>name</b>. You can still add or edit single holidays above afterwards.</p>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={importFile} />
          </div>
        </div>
      </div>
    </>
  );
}
