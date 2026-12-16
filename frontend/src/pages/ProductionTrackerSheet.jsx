import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Film,
  Link2,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Send,
  Table2,
} from 'lucide-react';

import contentApi from '../services/contentApi';
import clientsApi from '../services/clientsApi';
import { apiErrorMessage } from '../services/api';
import { useNotice } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import {
  canonicalDepartmentName,
  isVideoEditorDepartment,
} from '../constants/contentDepartments';
import { safeHttpUrl } from '../utils/format';
import ContentCalendarSubnav from '../components/content/ContentCalendarSubnav';

const FORMAT_OPTIONS = [
  'Reel',
  'Post',
  'Carousel',
  'Short',
  'Story',
  'YouTube',
  'Static Graphic',
];
const STATUS_OPTIONS = [
  { value: 'planning', label: 'Not Started', tone: 'neutral' },
  { value: 'in_production', label: 'Editing', tone: 'warning' },
  { value: 'smm_review', label: 'Sent for Review', tone: 'accent' },
  { value: 'completed', label: 'Completed', tone: 'success' },
  { value: 'revision_requested', label: 'Revisions', tone: 'danger' },
  { value: 'published', label: 'Posted', tone: 'info' },
];
const QUICK_TABS = [
  { key: 'all', label: 'All' },
  { key: 'reels', label: 'Reels' },
  { key: 'posts', label: 'Posts' },
  { key: 'in_production', label: 'Editing' },
  { key: 'smm_review', label: 'Sent for Review' },
  { key: 'completed', label: 'Completed' },
  { key: 'published', label: 'Posted' },
];

const dayName = (dateStr) => {
  if (!dateStr) return '—';
  const parsed = new Date(`${String(dateStr).slice(0, 10)}T12:00:00`);
  return Number.isNaN(parsed.valueOf())
    ? '—'
    : parsed.toLocaleDateString('en', { weekday: 'short' });
};

const monthTitle = (month) => {
  if (!month) return 'All Months';
  const parsed = new Date(`${month}-01T12:00:00`);
  return Number.isNaN(parsed.valueOf())
    ? month
    : parsed.toLocaleDateString('en', { month: 'short', year: 'numeric' });
};

const currentMonthKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const todayDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function ProductionTrackerSheet() {
  const { user, hasRole } = useAuth();
  const setNotice = useNotice();
  const [items, setItems] = useState([]);
  const [options, setOptions] = useState({ clients: [], people: [] });
  const [month, setMonth] = useState('');
  const [clientId, setClientId] = useState('');
  const [search, setSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState('all');
  const [sheetTab, setSheetTab] = useState('tracker');
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [draftRow, setDraftRow] = useState({
    contentDate: todayDate(),
    clientId: '',
    platform: 'Instagram',
    contentType: 'Reel',
    topic: '',
    designerId: '',
    productionStatus: 'planning',
    assetLink: '',
    finalDeliveryLink: '',
    notes: '',
  });

  const canCreate =
    hasRole('admin') ||
    canonicalDepartmentName(user?.department?.name) === 'SMM';
  const canEdit = canCreate || hasRole('department_manager');
  const canEditorSubmit =
    !canEdit && isVideoEditorDepartment(user?.department?.name);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [contentRes, optionsRes, clientsRes] = await Promise.all([
        contentApi.list(),
        contentApi.options().catch(() => ({ clients: [], people: [] })),
        clientsApi.options().catch(() => []),
      ]);
      setItems(contentRes?.items || []);
      setOptions({
        clients: clientsRes?.length ? clientsRes : optionsRes?.clients || [],
        people: optionsRes?.people || [],
      });
    } catch (err) {
      setError(
        apiErrorMessage(err, 'Could not load Content Calendar sheets view.')
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const monthScoped = useMemo(() => {
    if (!month) return items;
    return items.filter((item) =>
      String(item.contentDate || '').startsWith(month)
    );
  }, [items, month]);

  const stats = useMemo(
    () => ({
      total: monthScoped.length,
      editing: monthScoped.filter((i) => i.status === 'in_production').length,
      review: monthScoped.filter((i) =>
        ['smm_review', 'final_review', 'plan_review'].includes(i.status)
      ).length,
      completedOrPosted: monthScoped.filter(
        (i) =>
          ['approved', 'completed', 'published'].includes(i.status) ||
          i.publishingStatus === 'published'
      ).length,
    }),
    [monthScoped]
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthScoped.filter((item) => {
      if (
        clientId &&
        String(item.clientId || item.client?.id || '') !== clientId
      )
        return false;
      if (
        quickFilter === 'reels' &&
        !String(item.contentType || '')
          .toLowerCase()
          .includes('reel') &&
        !String(item.contentType || '')
          .toLowerCase()
          .includes('short')
      )
        return false;
      if (
        quickFilter === 'posts' &&
        !['post', 'carousel', 'static graphic'].some((t) =>
          String(item.contentType || '')
            .toLowerCase()
            .includes(t)
        )
      )
        return false;
      if (
        ['in_production', 'smm_review', 'completed', 'published'].includes(
          quickFilter
        )
      ) {
        if (
          quickFilter === 'published' &&
          item.status !== 'published' &&
          item.publishingStatus !== 'published'
        )
          return false;
        else if (
          quickFilter === 'completed' &&
          !['completed', 'approved'].includes(item.status)
        )
          return false;
        else if (
          quickFilter !== 'published' &&
          quickFilter !== 'completed' &&
          item.status !== quickFilter
        )
          return false;
      }
      if (q) {
        const text =
          `${item.topic || ''} ${item.clientName || ''} ${item.designer?.name || ''} ${item.assignedTo?.name || ''} ${item.platform || ''} ${item.notes || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [monthScoped, clientId, quickFilter, search]);

  async function patchRow(rowId, patch, labelText = 'Row updated') {
    if (!canEdit && !canEditorSubmit) return;
    setSavingId(rowId);
    setError('');
    try {
      const updated = canEdit
        ? await contentApi.update(rowId, patch)
        : await contentApi.editorSubmit(rowId, {
            status: patch.productionStatus,
            finalDeliveryLink: patch.finalDeliveryLink,
            notes: patch.notes,
          });
      setItems((prev) => prev.map((it) => (it.id === rowId ? updated : it)));
      setNotice(labelText);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not update content row.'));
    } finally {
      setSavingId(null);
    }
  }

  async function submitNewRow(e) {
    e.preventDefault();
    if (!draftRow.topic.trim() || draftRow.topic.trim().length < 2) {
      setError('Enter a topic of at least 2 characters.');
      return;
    }
    setSavingId('new');
    setError('');
    try {
      const clientObj = options.clients.find(
        (c) => String(c.id) === String(draftRow.clientId)
      );
      const created = await contentApi.create({
        contentDate: draftRow.contentDate || todayDate(),
        clientId: draftRow.clientId ? Number(draftRow.clientId) : null,
        clientName: clientObj?.name || undefined,
        department: 'SMM',
        platform: draftRow.platform || 'Instagram',
        contentType: draftRow.contentType || 'Reel',
        topic: draftRow.topic.trim(),
        designerId: draftRow.designerId ? Number(draftRow.designerId) : null,
        productionStatus: draftRow.productionStatus || 'planning',
        assetLink: draftRow.assetLink.trim() || null,
        finalDeliveryLink: draftRow.finalDeliveryLink.trim() || null,
        notes: draftRow.notes.trim() || null,
      });
      setItems((prev) => [created, ...prev]);
      setAdding(false);
      setDraftRow({
        contentDate: todayDate(),
        clientId: '',
        platform: 'Instagram',
        contentType: 'Reel',
        topic: '',
        designerId: '',
        productionStatus: 'planning',
        assetLink: '',
        finalDeliveryLink: '',
        notes: '',
      });
      setNotice('New production tracker row created.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not create content row.'));
    } finally {
      setSavingId(null);
    }
  }

  const editors = options.people || [];

  return (
    <main className="page prod-sheet-page">
      <ContentCalendarSubnav />

      <header className="prod-sheet-header">
        <div>
          <div className="prod-sheet-title-row">
            <h1>
              Sage GFX — Content Calendar (
              {month ? monthTitle(month) : monthTitle(currentMonthKey())})
            </h1>
            <span className="prod-sheet-badge">
              <Table2 size={12} /> SHEETS VIEW
            </span>
          </div>
          <p className="muted">
            Click any text cell to edit inline · Change Format, Editor, or
            Status dropdowns directly in the grid.
          </p>
        </div>

        <div className="prod-sheet-controls">
          <input
            type="month"
            className="input input-sm"
            aria-label="Filter by month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            title="Filter by month (leave empty for all)"
          />
          <select
            className="select select-sm"
            aria-label="Filter by client"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          >
            <option value="">All Clients</option>
            {options.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="editor-search prod-sheet-search">
            <Search size={14} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search topic, client, editor..."
            />
          </label>
          <button
            type="button"
            className="btn btn-sm"
            onClick={load}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'smm-spinning' : ''} />
          </button>
          {canCreate && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setAdding((v) => !v)}
            >
              <Plus size={14} /> Add Row
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="prod-sheet-kpis">
        <article className="prod-kpi-card">
          <div>
            <span>Total Items</span>
            <strong>{stats.total}</strong>
          </div>
          <CalendarDays size={18} />
        </article>
        <article className="prod-kpi-card tone-warning">
          <div>
            <span>Editing</span>
            <strong>{stats.editing}</strong>
          </div>
          <Scissors size={18} />
        </article>
        <article className="prod-kpi-card tone-accent">
          <div>
            <span>Sent for Review</span>
            <strong>{stats.review}</strong>
          </div>
          <Send size={18} />
        </article>
        <article className="prod-kpi-card tone-success">
          <div>
            <span>Completed / Posted</span>
            <strong>{stats.completedOrPosted}</strong>
          </div>
          <CheckCircle2 size={18} />
        </article>
      </div>

      <div
        className="prod-sheet-filter-pills"
        role="tablist"
        aria-label="Quick production filters"
      >
        {QUICK_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={quickFilter === t.key}
            className={`prod-quick-pill${quickFilter === t.key ? ' active' : ''}`}
            onClick={() => setQuickFilter(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {adding && canCreate && (
        <form className="card prod-add-row-form" onSubmit={submitNewRow}>
          <div className="prod-add-row-grid">
            <label>
              Publish Date *
              <input
                type="date"
                className="input input-sm"
                value={draftRow.contentDate}
                onChange={(e) =>
                  setDraftRow((d) => ({ ...d, contentDate: e.target.value }))
                }
                required
              />
            </label>
            <label>
              Client
              <select
                className="select select-sm"
                value={draftRow.clientId}
                onChange={(e) =>
                  setDraftRow((d) => ({ ...d, clientId: e.target.value }))
                }
              >
                <option value="">Select client…</option>
                {options.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Platform
              <select
                className="select select-sm"
                value={draftRow.platform}
                onChange={(e) =>
                  setDraftRow((d) => ({ ...d, platform: e.target.value }))
                }
              >
                {[
                  'Instagram',
                  'Facebook',
                  'LinkedIn',
                  'YouTube',
                  'TikTok',
                  'X',
                ].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Format
              <select
                className="select select-sm"
                value={draftRow.contentType}
                onChange={(e) =>
                  setDraftRow((d) => ({ ...d, contentType: e.target.value }))
                }
              >
                {FORMAT_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <label className="wide">
              Topic / Hook *
              <input
                className="input input-sm"
                value={draftRow.topic}
                onChange={(e) =>
                  setDraftRow((d) => ({ ...d, topic: e.target.value }))
                }
                placeholder="e.g. Festive Streetwear Drop — POV Reel"
                required
              />
            </label>
            <label>
              Editor
              <select
                className="select select-sm"
                value={draftRow.designerId}
                onChange={(e) =>
                  setDraftRow((d) => ({ ...d, designerId: e.target.value }))
                }
              >
                <option value="">Unassigned</option>
                {editors.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select
                className="select select-sm"
                value={draftRow.productionStatus}
                onChange={(e) =>
                  setDraftRow((d) => ({
                    ...d,
                    productionStatus: e.target.value,
                  }))
                }
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Raw / Drive Link
              <input
                type="url"
                className="input input-sm"
                value={draftRow.assetLink}
                onChange={(e) =>
                  setDraftRow((d) => ({ ...d, assetLink: e.target.value }))
                }
                placeholder="https://drive.google.com/..."
              />
            </label>
            <label>
              Final Render Link
              <input
                type="url"
                className="input input-sm"
                value={draftRow.finalDeliveryLink}
                onChange={(e) =>
                  setDraftRow((d) => ({
                    ...d,
                    finalDeliveryLink: e.target.value,
                  }))
                }
                placeholder="https://drive.google.com/..."
              />
            </label>
            <label className="wide">
              Notes / Revisions
              <input
                className="input input-sm"
                value={draftRow.notes}
                onChange={(e) =>
                  setDraftRow((d) => ({ ...d, notes: e.target.value }))
                }
                placeholder="Captions, edit notes, music cue..."
              />
            </label>
          </div>
          <div className="prod-add-row-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setAdding(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={savingId === 'new'}
            >
              {savingId === 'new' ? 'Saving…' : 'Save Row'}
            </button>
          </div>
        </form>
      )}

      <div className="prod-sheet-toolbar" aria-label="Worksheet status">
        <div className="prod-sheet-toolbar-title">
          <Table2 size={15} aria-hidden="true" />
          <strong>Daily Production Tracker</strong>
          <span>{rows.length} {rows.length === 1 ? 'row' : 'rows'}</span>
        </div>
        <span className="prod-sheet-save-hint">Edit a cell and leave it to save</span>
      </div>
      <div className="prod-sheet-grid-wrap">
        <table className="prod-sheet-table">
          <thead>
            <tr>
              <th className="col-num">#</th>
              <th>
                <span>A</span> Publish Date
              </th>
              <th>
                <span>B</span> Day
              </th>
              <th>
                <span>C</span> Client
              </th>
              <th>
                <span>D</span> Format
              </th>
              <th>
                <span>E</span> Topic / Hook
              </th>
              <th>
                <span>F</span> Editor
              </th>
              <th>
                <span>G</span> Status
              </th>
              {(sheetTab === 'tracker' || sheetTab === 'links') && (
                <th>
                  <span>H</span> Raw / Drive Link
                </th>
              )}
              {(sheetTab === 'tracker' || sheetTab === 'links') && (
                <th>
                  <span>I</span> Final Render Link
                </th>
              )}
              {sheetTab === 'tracker' && (
                <th>
                  <span>J</span> Notes / Revisions
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {loading && !items.length && (
              <tr>
                <td colSpan={11} className="empty">
                  Loading content calendar rows…
                </td>
              </tr>
            )}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={11} className="empty">
                  No content rows match the selected filters.
                </td>
              </tr>
            )}
            {rows.map((item, idx) => {
              const busy = savingId === item.id;
              return (
                <tr key={item.id} className={busy ? 'row-saving' : ''}>
                  <td className="col-num">{idx + 1}</td>
                  <td>
                    <input
                      type="date"
                      className="sheet-cell-input"
                      defaultValue={item.contentDate || ''}
                      disabled={!canEdit || busy}
                      onBlur={(e) => {
                        if (
                          e.target.value &&
                          e.target.value !== (item.contentDate || '')
                        ) {
                          patchRow(
                            item.id,
                            { contentDate: e.target.value },
                            'Publish date saved'
                          );
                        }
                      }}
                    />
                  </td>
                  <td className="sheet-day">{dayName(item.contentDate)}</td>
                  <td>
                    <select
                      className="sheet-cell-select"
                      value={item.clientId || ''}
                      disabled={!canEdit || busy}
                      onChange={(e) => {
                        const nextId = e.target.value
                          ? Number(e.target.value)
                          : null;
                        const clientObj = options.clients.find(
                          (c) => c.id === nextId
                        );
                        patchRow(
                          item.id,
                          {
                            clientId: nextId,
                            clientName: clientObj?.name || '',
                          },
                          'Client updated'
                        );
                      }}
                    >
                      <option value="">{item.clientName || '—'}</option>
                      {options.clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className={`sheet-cell-select sheet-format-pill sheet-format-${String(
                        item.contentType || 'reel'
                      )
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')}`}
                      value={item.contentType || 'Reel'}
                      disabled={!canEdit || busy}
                      onChange={(e) =>
                        patchRow(
                          item.id,
                          { contentType: e.target.value },
                          'Format updated'
                        )
                      }
                    >
                      {!FORMAT_OPTIONS.includes(item.contentType) &&
                        item.contentType && (
                          <option value={item.contentType}>
                            {item.contentType}
                          </option>
                        )}
                      {FORMAT_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="text"
                      className="sheet-cell-input topic-cell"
                      defaultValue={item.topic || ''}
                      disabled={!canEdit || busy}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val.length >= 2 && val !== (item.topic || '')) {
                          patchRow(item.id, { topic: val }, 'Topic saved');
                        }
                      }}
                    />
                  </td>
                  <td>
                    <select
                      className="sheet-cell-select"
                      value={item.designerId || item.assignedToId || ''}
                      disabled={!canEdit || busy}
                      onChange={(e) =>
                        patchRow(
                          item.id,
                          {
                            designerId: e.target.value
                              ? Number(e.target.value)
                              : null,
                          },
                          'Editor updated'
                        )
                      }
                    >
                      <option value="">Unassigned</option>
                      {editors.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className={`sheet-cell-select sheet-status-${item.status}`}
                      value={item.status || 'planning'}
                      disabled={(!canEdit && !canEditorSubmit) || busy}
                      onChange={(e) =>
                        patchRow(
                          item.id,
                          { productionStatus: e.target.value },
                          'Status updated'
                        )
                      }
                    >
                      {!STATUS_OPTIONS.some((s) => s.value === item.status) && (
                        <option value={item.status}>{item.status}</option>
                      )}
                      {(canEdit
                        ? STATUS_OPTIONS
                        : STATUS_OPTIONS.filter(
                            (s) =>
                              ['in_production', 'smm_review'].includes(
                                s.value
                              ) || s.value === item.status
                          )
                      ).map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  {(sheetTab === 'tracker' || sheetTab === 'links') && (
                    <td>
                      <div className="sheet-link-cell">
                        <input
                          type="url"
                          className="sheet-cell-input"
                          placeholder="Paste drive link..."
                          defaultValue={item.assetLink || ''}
                          disabled={!canEdit || busy}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val !== (item.assetLink || '')) {
                              patchRow(
                                item.id,
                                { assetLink: val || null },
                                'Drive link saved'
                              );
                            }
                          }}
                        />
                        {safeHttpUrl(item.assetLink) && (
                          <a
                            href={safeHttpUrl(item.assetLink)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open Drive link"
                          >
                            <ExternalLink size={13} />
                          </a>
                        )}
                      </div>
                    </td>
                  )}
                  {(sheetTab === 'tracker' || sheetTab === 'links') && (
                    <td>
                      <div className="sheet-link-cell">
                        <input
                          type="url"
                          className="sheet-cell-input"
                          placeholder="Paste final export..."
                          defaultValue={
                            item.finalDeliveryLink || item.draftLink || ''
                          }
                          disabled={(!canEdit && !canEditorSubmit) || busy}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (
                              val !==
                              (item.finalDeliveryLink || item.draftLink || '')
                            ) {
                              patchRow(
                                item.id,
                                { finalDeliveryLink: val || null },
                                'Render link saved'
                              );
                            }
                          }}
                        />
                        {safeHttpUrl(
                          item.finalDeliveryLink || item.draftLink
                        ) && (
                          <a
                            href={safeHttpUrl(
                              item.finalDeliveryLink || item.draftLink
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open final render"
                          >
                            <ExternalLink size={13} />
                          </a>
                        )}
                      </div>
                    </td>
                  )}
                  {sheetTab === 'tracker' && (
                    <td>
                      <input
                        type="text"
                        className="sheet-cell-input notes-cell"
                        placeholder="Add notes or revision instructions..."
                        defaultValue={item.notes || item.feedback || ''}
                        disabled={(!canEdit && !canEditorSubmit) || busy}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val !== (item.notes || '')) {
                            patchRow(
                              item.id,
                              { notes: val || null },
                              'Notes saved'
                            );
                          }
                        }}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <footer className="prod-sheet-footer-tabs">
        <div className="prod-sheet-tab-buttons">
          <button
            type="button"
            className={`prod-bottom-tab${sheetTab === 'tracker' ? ' active' : ''}`}
            onClick={() => setSheetTab('tracker')}
          >
            <Table2 size={14} /> Daily Production Tracker
          </button>
          <Link to="/content/master" className="prod-bottom-tab">
            <Film size={14} /> Monthly Calendar Grid
          </Link>
          <button
            type="button"
            className={`prod-bottom-tab${sheetTab === 'links' ? ' active' : ''}`}
            onClick={() => setSheetTab('links')}
          >
            <Link2 size={14} /> Client Drive &amp; Brand Links
          </button>
        </div>
        <span className="muted small-text">
          Changes save directly to CRM database · {rows.length} rows shown
        </span>
      </footer>
    </main>
  );
}
