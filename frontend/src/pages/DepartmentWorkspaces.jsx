import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import contentWorkspaceApi from '../services/contentWorkspaceApi';
import {
  CONTENT_WORKSPACE_DEPARTMENTS,
  canonicalDepartmentName,
} from '../constants/contentDepartments';
import useAuth from '../hooks/useAuth';
import { safeHttpUrl } from '../utils/format';
import ContentCalendarSubnav from '../components/content/ContentCalendarSubnav';

const asMessage = (e) =>
  e?.response?.data?.message || e?.message || 'Workspace request failed.';
const HISTORICAL_DEPARTMENTS = ['Graphic Design', 'Video & Reel Editing'];

export default function DepartmentWorkspaces() {
  const { user, hasRole } = useAuth();
  const ownDepartment = canonicalDepartmentName(user?.department?.name);
  const canManageAll = hasRole('admin');
  const initialDepartment = new URLSearchParams(window.location.search).get(
    'department'
  );
  const allowedDepartments = CONTENT_WORKSPACE_DEPARTMENTS.filter(
    (name) => canManageAll || ownDepartment === 'SMM' || name === ownDepartment
  );
  const [department, setDepartment] = useState(
    allowedDepartments.includes(initialDepartment)
      ? initialDepartment
      : canManageAll || ownDepartment === 'SMM'
        ? 'SEO'
        : ownDepartment || 'SEO'
  );
  const [workspace, setWorkspace] = useState(null);
  const [historicalWorkspace, setHistoricalWorkspace] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const isHistorical = HISTORICAL_DEPARTMENTS.includes(department);
  const canWrite =
    !isHistorical &&
    (canManageAll ||
      (hasRole('department_manager') && ownDepartment === department));

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      if (isHistorical) {
        setWorkspace(null);
        setDraft(null);
        setHistoricalWorkspace(
          await contentWorkspaceApi.historicalWorkspace(department)
        );
      } else {
        const result = await contentWorkspaceApi.workspaceGet(department);
        setHistoricalWorkspace(null);
        setWorkspace(result);
        setDraft(structuredClone(result));
      }
    } catch (e) {
      setError(asMessage(e));
    } finally {
      setLoading(false);
    }
  }, [department, isHistorical]);
  useEffect(() => {
    load();
  }, [load]);

  const dirty = useMemo(
    () => JSON.stringify(workspace) !== JSON.stringify(draft),
    [workspace, draft]
  );
  function setCell(rowId, columnId, value) {
    setDraft((old) => ({
      ...old,
      rows: old.rows.map((row) =>
        row.id !== rowId
          ? row
          : { ...row, cells: { ...row.cells, [columnId]: value } }
      ),
    }));
  }
  async function save() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await contentWorkspaceApi.workspaceSave({
        ...draft,
        expectedVersion: workspace.version,
      });
      setWorkspace(result);
      setDraft(structuredClone(result));
      setNotice('Workspace saved.');
    } catch (e) {
      setError(asMessage(e));
    } finally {
      setSaving(false);
    }
  }
  function addRow() {
    const id =
      globalThis.crypto?.randomUUID?.() ||
      `row-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setDraft((old) => ({
      ...old,
      rows: [
        ...old.rows,
        {
          id,
          cells: Object.fromEntries(
            old.columns.map((column) => [column.id, ''])
          ),
        },
      ],
    }));
  }
  function removeRow(index) {
    setDraft((old) => ({
      ...old,
      rows: old.rows.filter((_, rowIndex) => rowIndex !== index),
    }));
  }
  function addColumn() {
    const name = window.prompt('New column name');
    if (!name?.trim()) return;
    const id = `custom_${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')}_${Date.now().toString(36)}`;
    setDraft((old) => ({
      ...old,
      columns: [...old.columns, { id, name: name.trim(), type: 'text' }],
      rows: old.rows.map((row) => ({
        ...row,
        cells: { ...row.cells, [id]: '' },
      })),
    }));
  }

  return (
    <main className="page">
      <div className="page-header">
        <div>
          <h1>Department Workspaces</h1>
          <p>Department planning details within the Content Calendar.</p>
        </div>
        <button
          className="btn btn-sm"
          type="button"
          onClick={load}
          disabled={loading || saving}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      <ContentCalendarSubnav />
      <div className="content-sheet-toolbar">
        <label className="workspace-department-label">
          Department
          <select
            className="select"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
          >
            {CONTENT_WORKSPACE_DEPARTMENTS.filter(
              (name) =>
                canManageAll ||
                ownDepartment === 'SMM' ||
                name === ownDepartment
            ).map((name) => (
              <option key={name}>{name}</option>
            ))}
            {canManageAll && (
              <optgroup label="Historical · read only">
                {HISTORICAL_DEPARTMENTS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        {canWrite && (
          <>
            <button
              className="btn btn-sm"
              type="button"
              onClick={addRow}
              disabled={!draft || loading || saving}
            >
              <Plus size={14} /> Add row
            </button>
            <button
              className="btn btn-sm"
              type="button"
              onClick={addColumn}
              disabled={!draft || loading || saving}
            >
              <Plus size={14} /> Add column
            </button>
            <button
              className="btn btn-sm btn-primary"
              type="button"
              onClick={save}
              disabled={!dirty || saving}
            >
              <Save size={14} /> Save changes
            </button>
          </>
        )}
        {workspace && (
          <span className="muted">Version {workspace.version}</span>
        )}
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      {loading && <p className="muted">Loading workspace…</p>}
      {!loading && historicalWorkspace && (
        <section className="card historical-review">
          <h2 className="section-title">
            Historical data review · {historicalWorkspace.department}
          </h2>
          <p className="muted">
            Read-only spreadsheet snapshot. These rows were not reassigned or
            converted. Review each record before classifying it into an active
            department.
          </p>
          {historicalWorkspace.truncated && (
            <div className="alert">
              Showing the first 5,000 historical rows.
            </div>
          )}
          {!historicalWorkspace.exists ? (
            <p className="muted">
              No sheet with this name exists in the configured spreadsheet.
            </p>
          ) : !historicalWorkspace.headers.length ? (
            <p className="muted">This historical sheet has no readable rows.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    {historicalWorkspace.headers.map((header, i) => (
                      <th key={`${i}-${header}`}>
                        {header || `Column ${i + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {historicalWorkspace.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {historicalWorkspace.headers.map((_, colIndex) => (
                        <td key={colIndex}>{row[colIndex] || '—'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {!loading && draft && (
        <section className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {draft.columns.map((column) => (
                    <th key={column.id}>{column.name}</th>
                  ))}
                  {canWrite && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {draft.rows.map((row, index) => (
                  <tr key={row.id || `new-${index}`}>
                    {draft.columns.map((column) => (
                      <td key={column.id}>
                        {canWrite && !column.readOnly ? (
                          column.type === 'dropdown' ? (
                            <select
                              className="select"
                              value={row.cells[column.id] ?? ''}
                              onChange={(e) =>
                                setCell(row.id, column.id, e.target.value)
                              }
                            >
                              <option value="">—</option>
                              {(column.options || []).map((option) => (
                                <option key={option}>{option}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              className="input"
                              type={
                                ['date', 'time', 'number', 'url'].includes(
                                  column.type
                                )
                                  ? column.type
                                  : 'text'
                              }
                              value={row.cells[column.id] ?? ''}
                              onChange={(e) =>
                                setCell(row.id, column.id, e.target.value)
                              }
                            />
                          )
                        ) : column.id === 'day' && column.readOnly ? (
                          <span>{row.cells[column.id] || ''}</span>
                        ) : safeHttpUrl(row.cells[column.id]) ? (
                          <a
                            href={safeHttpUrl(row.cells[column.id])}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {row.cells[column.id]}
                          </a>
                        ) : (
                          row.cells[column.id] || '—'
                        )}
                      </td>
                    ))}
                    {canWrite && (
                      <td>
                        <button
                          className="icon-btn"
                          type="button"
                          aria-label="Delete row"
                          onClick={() => removeRow(index)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {!draft.rows.length && (
                  <tr>
                    <td
                      colSpan={draft.columns.length + (canWrite ? 1 : 0)}
                      className="muted"
                    >
                      No workspace rows yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
