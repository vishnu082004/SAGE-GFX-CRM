import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import contentApi from '../services/contentApi';
import ContentForm from '../components/content/ContentForm';
import ContentCalendarSubnav from '../components/content/ContentCalendarSubnav';
import Modal from '../components/Modal';
import useAuth from '../hooks/useAuth';

const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const today = () => dateKey(new Date());
const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
const dateText = (value) => value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString() : 'No date';
const STATUS = ['planning', 'in_production', 'smm_review', 'revision_requested', 'approved', 'published', 'cancelled'];

export default function MasterContentCalendar() {
  const { user, hasRole } = useAuth();
  const [items, setItems] = useState([]);
  const [options, setOptions] = useState({ clients: [], people: [] });
  const [month, setMonth] = useState(monthKey(new Date()));
  const [anchorDate, setAnchorDate] = useState(today());
  const [view, setView] = useState('month');
  const [filters, setFilters] = useState({ client: '', department: '', employee: '', contentType: '', platform: '', contentDate: '', dueDate: '', priority: '', publishing: '', status: '', approval: '', search: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [optionsWarning, setOptionsWarning] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [viewingItem, setViewingItem] = useState(null);
  const canCreate = hasRole('admin') || user?.department?.name === 'SMM';
  const canEdit = (item) => hasRole('admin')
    || (hasRole('department_manager') && user?.department?.name === item.department)
    || (user?.department?.name === 'SMM' && item.department === 'SMM');
  const openItem = (item) => (canEdit(item) ? setEditingItem(item) : setViewingItem(item));

  const load = useCallback(async () => {
    setLoading(true); setError(''); setOptionsWarning('');
    try {
      const [calendarResult, optionsResult] = await Promise.allSettled([contentApi.list(), contentApi.options()]);
      if (calendarResult.status === 'rejected') throw calendarResult.reason;
      setItems(calendarResult.value.items || []);
      if (optionsResult.status === 'fulfilled') setOptions(optionsResult.value);
      else setOptionsWarning('Client and employee filters could not load. Restart the Django API to load calendar options; existing content can still be viewed.');
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'Could not load the master calendar.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => items.filter((item) => {
    const text = `${item.topic || ''} ${item.clientName || ''} ${item.platform || ''}`.toLowerCase();
    return (!filters.search || text.includes(filters.search.toLowerCase()))
      && (!filters.client || String(item.client?.id || item.clientId) === filters.client)
      && (!filters.department || item.department === filters.department)
      && (!filters.employee || String(item.assignedTo?.id || item.assignedToId) === filters.employee)
      && (!filters.contentType || item.contentType === filters.contentType)
      && (!filters.platform || item.platform === filters.platform)
      && (!filters.contentDate || item.contentDate === filters.contentDate)
      && (!filters.dueDate || item.dueDate === filters.dueDate)
      && (!filters.priority || item.priority === filters.priority)
      && (!filters.publishing || (filters.publishing === 'published' ? item.status === 'published' : item.status !== 'published'))
      && (!filters.status || item.status === filters.status)
      && (!filters.approval || item.approvalStatus === filters.approval);
  }), [items, filters]);

  const scoped = useMemo(() => {
    if (view === 'month') return filtered.filter((item) => (item.contentDate || '').startsWith(month));
    if (view === 'day') return filtered.filter((item) => item.contentDate === anchorDate);
    if (view === 'week') {
      const monday = new Date(`${anchorDate}T00:00:00`); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      const start = dateKey(monday); const end = new Date(monday); end.setDate(end.getDate() + 7);
      const endKey = dateKey(end);
      return filtered.filter((item) => item.contentDate >= start && item.contentDate < endKey);
    }
    return filtered;
  }, [filtered, view, month, anchorDate]);

  const setFilter = (key) => (event) => setFilters((old) => ({ ...old, [key]: event.target.value }));
  function shift(delta) {
    if (view === 'month') { const date = new Date(`${month}-01T00:00:00`); date.setMonth(date.getMonth() + delta); setMonth(monthKey(date)); }
    else { const date = new Date(`${anchorDate}T00:00:00`); date.setDate(date.getDate() + delta * (view === 'week' ? 7 : 1)); setAnchorDate(dateKey(date)); }
  }
  const monthDate = new Date(`${month}-01T00:00:00`);
  const days = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
  const firstOffset = (monthDate.getDay() + 6) % 7;
  const byDay = new Map(); scoped.forEach((item) => { const key = item.contentDate; if (key) byDay.set(key, [...(byDay.get(key) || []), item]); });

  return <main className="page master-content-page">
    <div className="page-header"><div><h1>Content Calendar</h1><p>All content details, production schedules, department workspaces, and client approvals.</p></div>
      <div className="page-header-actions"><button className="btn btn-sm" type="button" onClick={load} disabled={loading}><RefreshCw size={14} /> Refresh</button>{canCreate && <button className="btn btn-primary btn-sm" type="button" onClick={() => setShowCreate(true)}><Plus size={14} /> Create content</button>}</div></div>
    <ContentCalendarSubnav />
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {optionsWarning && <div className="alert alert-warning" role="status">{optionsWarning}</div>}
    <section className="card master-filters">
      <input className="input" type="search" value={filters.search} onChange={setFilter('search')} placeholder="Search content, client, platform" aria-label="Search content" />
      <select className="select" value={filters.client} onChange={setFilter('client')} aria-label="Filter by client"><option value="">All clients</option>{options.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select className="select" value={filters.department} onChange={setFilter('department')} aria-label="Filter by department"><option value="">All departments</option>{['SEO', 'SMM', 'Web Development', 'Videography', 'Video Editing'].map((d) => <option key={d}>{d}</option>)}</select>
      <select className="select" value={filters.employee} onChange={setFilter('employee')} aria-label="Filter by employee"><option value="">All employees</option>{options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <select className="select" value={filters.contentType} onChange={setFilter('contentType')} aria-label="Filter by content type"><option value="">All content types</option>{[...new Set(items.map((i) => i.contentType).filter(Boolean))].sort().map((t) => <option key={t}>{t}</option>)}</select>
      <select className="select" value={filters.platform} onChange={setFilter('platform')} aria-label="Filter by platform"><option value="">All platforms</option>{[...new Set(items.map((i) => i.platform).filter(Boolean))].sort().map((p) => <option key={p}>{p}</option>)}</select>
      <label className="filter-date">Content date<input className="input" type="date" value={filters.contentDate} onChange={setFilter('contentDate')} /></label>
      <label className="filter-date">Due date<input className="input" type="date" value={filters.dueDate} onChange={setFilter('dueDate')} /></label>
      <select className="select" value={filters.priority} onChange={setFilter('priority')} aria-label="Filter by priority"><option value="">All priorities</option>{['low', 'medium', 'high', 'urgent'].map((p) => <option key={p}>{p}</option>)}</select>
      <select className="select" value={filters.status} onChange={setFilter('status')} aria-label="Filter by production status"><option value="">All production statuses</option>{STATUS.map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}</select>
      <select className="select" value={filters.publishing} onChange={setFilter('publishing')} aria-label="Filter by publishing status"><option value="">All publishing status</option><option value="not_published">Not published</option><option value="published">Published</option></select>
      <select className="select" value={filters.approval} onChange={setFilter('approval')} aria-label="Filter by client approval"><option value="">All approval statuses</option>{['not_sent', 'pending_client_response', 'resubmitted', 'approved', 'rejected', 'changes_requested', 'final_approved'].map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}</select>
    </section>
    <div className="content-sheet-toolbar master-calendar-toolbar">
      <div className="segmented-control" role="group" aria-label="Calendar view">{[['month', 'Month'], ['week', 'Week'], ['day', 'Day'], ['table', 'Table'], ['kanban', 'Kanban']].map(([key, label]) => <button type="button" key={key} className={view === key ? 'is-active' : ''} onClick={() => setView(key)}>{label}</button>)}</div>
      <button className="icon-btn" type="button" onClick={() => shift(-1)} aria-label="Previous period"><ChevronLeft size={16} /></button>
      <strong>{view === 'month' ? monthDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : dateText(anchorDate)}</strong>
      <button className="icon-btn" type="button" onClick={() => shift(1)} aria-label="Next period"><ChevronRight size={16} /></button>
      <span className="muted">{scoped.length} records</span>
    </div>
    {loading && <p className="muted">Loading calendar…</p>}
    {!loading && view === 'month' && <section className="master-month-grid">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div className="master-day-heading" key={d}>{d}</div>)}
      {Array.from({ length: firstOffset }, (_, i) => <div key={`blank-${i}`} className="master-day is-blank" />)}
      {Array.from({ length: days }, (_, i) => { const key = `${month}-${String(i + 1).padStart(2, '0')}`; return <div key={key} className="master-day"><strong>{i + 1}</strong>{(byDay.get(key) || []).map((item) => <button type="button" className="master-calendar-item" key={item.id} onClick={() => openItem(item)}><small>{item.department || 'Unassigned'} · {item.clientName || 'No client'}</small><div>{item.topic}</div><small>{item.assignedTo?.name || 'Unassigned'} · {item.contentType || 'Content'}</small><small>{item.platform || 'No platform'} · {item.priority || 'No priority'}</small><small>{item.status?.replaceAll('_', ' ') || 'planning'} · {item.approvalStatus?.replaceAll('_', ' ') || 'not sent'}</small></button>)}</div>; })}
    </section>}
    {!loading && (view === 'table' || view === 'week' || view === 'day') && <section className="card"><div className="table-wrap"><table className="data-table"><thead><tr><th>Date</th><th>Client / Topic</th><th>Details</th><th>Department</th><th>Employee</th><th>Priority</th><th>Production</th><th>Approval</th><th>Due</th><th>Links</th></tr></thead><tbody>{scoped.map((item) => <tr key={item.id}><td>{dateText(item.contentDate)}</td><td><strong>{item.clientName || 'No client'}</strong><br /><button type="button" className="link-button" onClick={() => openItem(item)}>{item.topic}</button></td><td>{[item.contentType, item.platform].filter(Boolean).join(' · ') || '—'}<br /><small>{item.description || item.caption || ''}</small></td><td>{item.department || '—'}</td><td>{item.assignedTo?.name || '—'}</td><td>{item.priority || '—'}</td><td>{item.status?.replaceAll('_', ' ') || '—'}<br />{item.publishingStatus?.replaceAll('_', ' ') || ''}</td><td>{item.approvalStatus?.replaceAll('_', ' ') || '—'}</td><td>{dateText(item.dueDate)}</td><td>{[['Draft', item.draftLink], ['Final', item.finalDeliveryLink], ['Published', item.publishedUrl]].filter(([, url]) => url).map(([name, url]) => <a key={name} href={url} target="_blank" rel="noreferrer">{name} </a>)}</td></tr>)}{!scoped.length && <tr><td colSpan="10" className="muted">No content matches this period and filter set.</td></tr>}</tbody></table></div></section>}
    {!loading && view === 'kanban' && <section className="master-kanban">{STATUS.filter((status) => status !== 'cancelled').map((status) => <div className="card master-kanban-column" key={status}><h2>{status.replaceAll('_', ' ')} <span>{scoped.filter((item) => item.status === status).length}</span></h2>{scoped.filter((item) => item.status === status).map((item) => <button type="button" className="master-kanban-card" key={item.id} onClick={() => openItem(item)}><strong>{item.topic}</strong><div>{item.clientName}</div><small>{item.department} · {item.assignedTo?.name || 'Unassigned'}</small><small>{item.contentType || 'Content'} · {item.platform || 'No platform'}</small><small>Due {dateText(item.dueDate)} · {item.priority || 'No priority'}</small><small>Approval: {item.approvalStatus?.replaceAll('_', ' ') || 'not sent'}</small></button>)}</div>)}</section>}
    {(showCreate || editingItem) && <ContentForm item={editingItem || undefined} options={options} defaultDate={today()} onClose={() => { setShowCreate(false); setEditingItem(null); }} onSaved={async () => { setShowCreate(false); setEditingItem(null); await load(); }} />}
    {viewingItem && <Modal title={viewingItem.topic || 'Content details'} onClose={() => setViewingItem(null)} width="760px">
      <dl className="content-detail-list">{[['Client', viewingItem.clientName], ['Department', viewingItem.department], ['Content date', dateText(viewingItem.contentDate)], ['Start date', dateText(viewingItem.startDate)], ['Due date', dateText(viewingItem.dueDate)], ['Assigned employee', viewingItem.assignedTo?.name], ['Content type', viewingItem.contentType], ['Platform', viewingItem.platform], ['Priority', viewingItem.priority], ['Production status', viewingItem.status], ['Approval status', viewingItem.approvalStatus], ['Publishing status', viewingItem.publishingStatus], ['Description', viewingItem.description], ['Caption', viewingItem.caption], ['Notes', viewingItem.notes]].map(([name, value]) => <React.Fragment key={name}><dt>{name}</dt><dd>{value || '—'}</dd></React.Fragment>)}
        {[[ 'Asset', viewingItem.assetLink], ['Draft', viewingItem.draftLink], ['Final delivery', viewingItem.finalDeliveryLink], ['Published URL', viewingItem.publishedUrl]].map(([name, url]) => <React.Fragment key={name}><dt>{name}</dt><dd>{url ? <a href={url} target="_blank" rel="noreferrer">Open link</a> : '—'}</dd></React.Fragment>)}</dl>
    </Modal>}
  </main>;
}
