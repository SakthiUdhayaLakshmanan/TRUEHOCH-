import { useApp } from '../AppContext';
import { fmt } from '../lib/util';

/** Shows the Manager → HR approval steps for a leave or comp-off request. */
export function ApprovalTrail({ r }) {
  const { byId } = useApp();
  const name = id => byId[id]?.full_name || '—';
  const steps = [{ cls: 'done', text: `Applied on ${fmt(r.created_at)}` }];

  if (r.manager_at) {
    steps.push({ cls: r.status === 'rejected' && !r.hr_at ? 'bad' : 'done', text: `Manager ${name(r.manager_id)}: ${r.status === 'rejected' && !r.hr_at ? 'rejected' : 'approved'} on ${fmt(r.manager_at)}`, rem: r.manager_remarks });
  } else if (r.status === 'pending_manager') {
    steps.push({ cls: 'now', text: `Waiting for manager ${name(byId[r.employee_id]?.manager_id)}` });
  }
  if (r.hr_at) {
    steps.push({ cls: r.status === 'rejected' ? 'bad' : 'done', text: `HR ${name(r.hr_id)}: ${r.status === 'rejected' ? 'rejected' : 'approved'} on ${fmt(r.hr_at)}`, rem: r.hr_remarks });
  } else if (r.status === 'pending_hr') {
    steps.push({ cls: 'now', text: 'Waiting for HR approval' });
  }
  if (r.status === 'cancelled') steps.push({ cls: 'bad', text: `Cancelled${r.cancelled_at ? ' on ' + fmt(r.cancelled_at) : ''}` });

  return (
    <div style={{ marginTop: 14 }}>
      <label>Approval trail</label>
      {steps.map((s, i) => (
        <div key={i} className={`stepper ${s.cls}`} style={{ padding: '4px 0' }}>
          <span><span className="dot" />{s.text}</span>
          {s.rem && <span style={{ width: '100%', paddingLeft: 12 }}>“{s.rem}”</span>}
        </div>
      ))}
    </div>
  );
}
