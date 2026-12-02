import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import leadsApi from '../services/leadsApi';
import { apiErrorMessage } from '../services/api';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

const EMPTY = { name: '', company: '', contactPerson: '', email: '', phone: '', source: '', status: 'new', estimatedValue: '', followUpDate: '', notes: '' };
const STAGES = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'];
const label = (s) => s.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());

export default function Leads() {
  const [rows, setRows] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const notice = useNotice();

  async function reload() {
    try { setRows(await leadsApi.list()); setError(''); }
    catch (e) { setError(apiErrorMessage(e, 'Could not load leads')); setRows([]); }
  }
  useEffect(() => { reload(); }, []);

  function change(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  async function save(e) {
    e.preventDefault();
    setSaving(true); setError('');
    const payload = { ...form, estimatedValue: form.estimatedValue || null, followUpDate: form.followUpDate || null };
    try {
      if (form.id) await leadsApi.update(form.id, payload);
      else await leadsApi.create(payload);
      setForm(null); await reload(); notice(form.id ? 'Lead updated.' : 'Lead added.');
    } catch (err) { setError(apiErrorMessage(err, 'Could not save lead')); }
    finally { setSaving(false); }
  }
  async function remove(row) {
    if (!window.confirm(`Delete lead “${row.name}”?`)) return;
    try { await leadsApi.remove(row.id); await reload(); notice('Lead deleted.'); }
    catch (e) { setError(apiErrorMessage(e, 'Could not delete lead')); }
  }

  return <div>
    <div className="page-head"><div><h1>Leads</h1><p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>Track prospective clients and follow-ups.</p></div>
      <button type="button" className="btn btn-primary" onClick={() => { setError(''); setForm({ ...EMPTY }); }}><Plus size={15} />New lead</button>
    </div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {form && <form className="card mb-16" onSubmit={save}>
      <h2>{form.id ? 'Edit lead' : 'New lead'}</h2>
      <div className="grid-2">
        {[['name','Lead / person name *'],['company','Company'],['contactPerson','Contact person'],['email','Email'],['phone','Phone'],['source','Lead source']].map(([key, title]) => <label className="field" key={key}>{title}<input className="input" required={key === 'name'} type={key === 'email' ? 'email' : 'text'} value={form[key] || ''} onChange={(e) => change(key, e.target.value)} /></label>)}
        <label className="field">Stage<select className="select" value={form.status} onChange={(e) => change('status', e.target.value)}>{STAGES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></label>
        <label className="field">Estimated value<input className="input" type="number" min="0" step="0.01" value={form.estimatedValue || ''} onChange={(e) => change('estimatedValue', e.target.value)} /></label>
        <label className="field">Follow-up date<input className="input" type="date" value={form.followUpDate || ''} onChange={(e) => change('followUpDate', e.target.value)} /></label>
      </div>
      <label className="field">Notes<textarea className="textarea" value={form.notes || ''} onChange={(e) => change('notes', e.target.value)} /></label>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" className="btn" onClick={() => setForm(null)} disabled={saving}>Cancel</button><button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save lead'}</button></div>
    </form>}
    <div className="table-wrap"><table className="table"><thead><tr><th>Lead</th><th>Contact</th><th>Source</th><th>Stage</th><th>Value</th><th>Follow-up</th><th aria-label="Actions" /></tr></thead>
      <tbody>{rows === null ? <tr><td colSpan="7"><Loading block /></td></tr> : rows.length === 0 ? <tr><td colSpan="7" className="empty">No leads yet. Add your first lead to get started.</td></tr> : rows.map((row) => <tr key={row.id}>
        <td><strong>{row.name}</strong>{row.company && <div className="muted">{row.company}</div>}</td>
        <td>{row.contactPerson || '—'}<div className="muted">{row.email || row.phone || ''}</div></td><td>{row.source || '—'}</td><td>{label(row.status)}</td>
        <td>{row.estimatedValue ? Number(row.estimatedValue).toLocaleString() : '—'}</td><td>{row.followUpDate || '—'}</td>
        <td><div style={{ display: 'flex', gap: 6 }}><button className="icon-btn" type="button" aria-label={`Edit ${row.name}`} onClick={() => { setError(''); setForm({ ...EMPTY, ...row }); }}><Pencil size={15} /></button><button className="icon-btn" type="button" aria-label={`Delete ${row.name}`} onClick={() => remove(row)}><Trash2 size={15} /></button></div></td>
      </tr>)}</tbody></table></div>
  </div>;
}
