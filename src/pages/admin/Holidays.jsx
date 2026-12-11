import { useState } from 'react';
import { useApp } from '../../AppContext';
import { supabase } from '../../lib/supabase';
import { downloadExcel, readSheet } from '../../lib/excel';
import { Empty, MonthGrid, useMonth } from '../../components/ui';
import { DAY_NAMES, dow, fmt, fyLabel, fyOptions, fyRange, currentFY, todayISO } from '../../lib/util';

export default function Holidays() {
  const { holidays, weeklyOff, reload, toast } = useApp();
  const [fy, setFy] = useState(currentFY());
  const [d, setD] = useState('');
  const [n, setN] = useState('');
  const [a, b] = fyRange(fy);
  const [ym, nav] = useMonth();
  const hmap = new Map(holidays.map(x => [x.date, x.name]));
  const list = holidays.filter(h => h.date >= a && h.date <= b);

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

  return (
    <div className="two">
      <div className="card">
        <div className="sec-h">
          <h3>Holiday list</h3>
          <div className="row">
            <select value={fy} onChange={e => setFy(+e.target.value)} style={{ width: 'auto' }}>{fyOptions().map(y => <option key={y} value={y}>FY {fyLabel(y)}</option>)}</select>
            <button className="b-ln b-sm" onClick={() => downloadExcel(`Holidays-FY${fyLabel(fy)}`, [{ name: 'Holidays', rows: list.map(h => ({ date: h.date, day: DAY_NAMES[dow(h.date)], name: h.name })) }])}>⬇ Excel</button>
          </div>
        </div>
        <div className="tw"><table>
          <thead><tr><th>Date</th><th>Day</th><th>Holiday</th><th></th></tr></thead>
          <tbody>
            {list.map(h => (
              <tr key={h.date} style={h.date < todayISO() ? { opacity: .6 } : null}>
                <td>{fmt(h.date)}</td><td>{DAY_NAMES[dow(h.date)]}{weeklyOff.includes(dow(h.date)) && <span className="sm"> (weekly off)</span>}</td><td><b>{h.name}</b></td>
                <td><button className="b-ln b-sm" onClick={() => del(h)}>Remove</button></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={4}><Empty>No holidays in FY {fyLabel(fy)}</Empty></td></tr>}
          </tbody>
        </table></div>
        <div className="tfoot">{list.length} holiday(s)</div>
      </div>
      <div>
        <div className="card sec">
          <MonthGrid year={ym.y} month={ym.m} onNav={nav} compact renderDay={k => {
            const name = hmap.get(k), off = weeklyOff.includes(dow(k));
            return {
              cls: [name || off ? 'off' : '', d === k ? 'sel' : '', k === todayISO() ? 'today' : ''].join(' '),
              title: name || (off ? 'Weekly off' : 'Click to add a holiday'),
              onClick: () => { setD(k); setN(name || ''); },
              body: name ? <div className="sm">{name}</div> : null,
            };
          }} />
          <div className="legend"><span><i style={{ background: '#dc262640' }} />Holiday / weekly off</span><span>Click a date to add or edit</span></div>
        </div>
        <form className="card sec" onSubmit={add}>
          <h3>Add holiday</h3>
          <div className="field"><label>Date</label><input type="date" value={d} onChange={e => setD(e.target.value)} /></div>
          <div className="field"><label>Holiday name</label><input value={n} onChange={e => setN(e.target.value)} placeholder="e.g. Pongal" /></div>
          <button className="b-gr">Add holiday</button>
          <p className="sm">Holidays and weekly offs ({weeklyOff.map(x => DAY_NAMES[x]).join(' & ')}) are not counted when employees apply for leave. Changing holidays does not recalculate requests that were already submitted.</p>
        </form>
        <div className="card sec">
          <h3>Import holiday list</h3>
          <p className="sm">Upload an Excel/CSV with columns <b>date</b> and <b>name</b>.</p>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={importFile} />
        </div>
      </div>
    </div>
  );
}
