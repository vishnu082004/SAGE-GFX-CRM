import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Plus, RefreshCw, Search, Trash2 } from 'lucide-react';

import contentApi from '../services/contentApi';
import useAuth from '../hooks/useAuth';
import { canonicalDepartmentName } from '../constants/contentDepartments';
import ContentCalendarSubnav from '../components/content/ContentCalendarSubnav';

const SHEET_HEADERS = ['ID', 'Content Date', 'Client', 'Platform', 'Topic'];
const INITIAL_WIDTHS = {
  ID: 84,
  'Content Date': 150,
  Client: 220,
  Platform: 170,
  Topic: 460,
};
const FIELD_FOR_HEADER = {
  ID: 'id',
  'Content Date': 'contentDate',
  Client: 'clientName',
  Platform: 'platform',
  Topic: 'topic',
};
const API_FIELD_FOR_HEADER = {
  'Content Date': 'contentDate',
  Client: 'clientName',
  Platform: 'platform',
  Topic: 'topic',
};
const keyFor = (id, header) => `${id}:${header}`;
const newRequestId = () =>
  globalThis.crypto?.randomUUID?.() ||
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (part) => {
    const random = Math.floor(Math.random() * 16);
    return (part === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
const formatDate = (value) => {
  const match = String(value || '')
    .slice(0, 10)
    .match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
};
const dateInputValue = (value) => String(value || '').slice(0, 10);
const parsePastedDate = (value) => {
  const raw = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const match = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : raw;
};
const recordFromItem = (item) => ({
  id: item.id,
  contentDate: dateInputValue(
    item.contentDate || item.sheetRecord?.contentDate
  ),
  clientId: item.client?.id ?? null,
  clientName:
    item.client?.name ?? item.clientName ?? item.sheetRecord?.client ?? '',
  platform: item.platform ?? item.sheetRecord?.platform ?? '',
  topic: item.topic ?? item.sheetRecord?.topic ?? '',
});
const errorMessage = (error) =>
  error?.response?.data?.message ||
  error?.message ||
  'Could not save this cell.';

export default function ContentCalendar() {
  const { user, hasRole } = useAuth();
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState('');
  const [selectedCell, setSelectedCell] = useState(null);
  const [editingCell, setEditingCell] = useState(null);
  const [sort, setSort] = useState({
    header: 'Content Date',
    direction: 'asc',
  });
  const [widths, setWidths] = useState(INITIAL_WIDTHS);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState('idle');
  const [syncWarning, setSyncWarning] = useState('');
  const [savingCount, setSavingCount] = useState(0);
  const [cellStates, setCellStates] = useState({});
  const [error, setError] = useState('');
  const [canManage, setCanManage] = useState(false);
  const [canCreate, setCanCreate] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [sheetName, setSheetName] = useState('Content Calendar');
  const [sheetCheck, setSheetCheck] = useState({ state: 'idle', message: '' });
  const gridRef = useRef(null);
  const saveQueues = useRef(new Map());
  const createInFlight = useRef(new Set());
  const cellInFlight = useRef(new Set());
  const resizeState = useRef(null);

  const load = useCallback(async (refresh = false) => {
    setLoading(true);
    setSyncStatus(refresh ? 'refreshing' : 'loading');
    setError('');
    try {
      const result = await contentApi.list(refresh ? { refresh: 'true' } : {});
      if (!Array.isArray(result?.items) || !Array.isArray(result?.headers)) {
        throw new Error(
          'The content API response is missing spreadsheet headers or records.'
        );
      }
      if (
        result.headers.length !== SHEET_HEADERS.length ||
        result.headers.some((header, index) => header !== SHEET_HEADERS[index])
      ) {
        throw new Error(
          'The Content Calendar must use the exact five-column Google Sheets structure. The sheet was not changed.'
        );
      }
      setRows(
        result.items.map((item) => {
          const record = recordFromItem(item);
          return {
            id: item.id,
            record,
            baseline: { ...record },
            isNew: false,
            department: item.department,
          };
        })
      );
      setCanManage(Boolean(result.canManage));
      setCanCreate(Boolean(result.canCreate));
      setCanDelete(Boolean(result.canDelete));
      setSheetName(result.sheet || 'Content Calendar');
      setSyncStatus(result.syncStatus || 'success');
      setSyncWarning(result.syncWarning || '');
      setSelectedCell(null);
      setEditingCell(null);
      setCellStates({});
    } catch (loadError) {
      setError(errorMessage(loadError));
      setSyncStatus('failed');
      setSyncWarning(
        'The latest Content Calendar refresh failed. Previously loaded rows were kept.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visibleRows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const filtered = rows.filter(
      ({ record }) =>
        !needle ||
        [record.id, record.clientName, record.platform, record.topic].some(
          (value) =>
            String(value ?? '')
              .toLocaleLowerCase()
              .includes(needle)
        )
    );
    const { header, direction } = sort;
    const field = FIELD_FOR_HEADER[header];
    const multiplier = direction === 'asc' ? 1 : -1;
    return [...filtered].sort(
      (a, b) =>
        String(a.record[field] ?? '').localeCompare(
          String(b.record[field] ?? ''),
          undefined,
          { numeric: true }
        ) * multiplier
    );
  }, [rows, query, sort]);

  const dirty = rows.some(
    (row) =>
      row.isNew ||
      Object.keys(row.record).some(
        (field) => row.record[field] !== row.baseline[field]
      )
  );

  useEffect(() => {
    if (!dirty) return undefined;
    const warnBeforeLeave = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeave);
    return () => window.removeEventListener('beforeunload', warnBeforeLeave);
  }, [dirty]);

  const setCellState = (id, header, state) =>
    setCellStates((old) => ({ ...old, [keyFor(id, header)]: state }));

  const enqueueRowSave = useCallback((id, action) => {
    const previous = saveQueues.current.get(id) || Promise.resolve();
    const next = previous.catch(() => {}).then(action);
    saveQueues.current.set(id, next);
    return next.finally(() => {
      if (saveQueues.current.get(id) === next) saveQueues.current.delete(id);
    });
  }, []);

  const saveCell = useCallback(
    async (id, header, value, retry = false) => {
      const row = rows.find((candidate) => candidate.id === id);
      if (!row || !canManage || header === 'ID') return;
      const key = keyFor(id, header);
      const field = FIELD_FOR_HEADER[header];
      const targetValue =
        header === 'Client' ? String(value ?? '').trim() : value;
      if (!row.isNew && row.baseline[field] === targetValue) {
        if (header === 'Client' && row.record[field] !== targetValue) {
          setRows((old) =>
            old.map((candidate) =>
              candidate.id === id
                ? {
                    ...candidate,
                    record: { ...candidate.record, [field]: targetValue },
                  }
                : candidate
            )
          );
        }
        return;
      }
      if (!row.isNew && cellInFlight.current.has(key)) return;
      if (row.isNew) {
        if (createInFlight.current.has(id)) return;
        const changed = { ...row.record, [field]: targetValue };
        setRows((old) =>
          old.map((candidate) =>
            candidate.id === id ? { ...candidate, record: changed } : candidate
          )
        );
        if (
          !changed.contentDate ||
          !changed.platform.trim() ||
          changed.topic.trim().length < 2
        ) {
          setCellState(id, header, 'unsaved');
          return;
        }
        setCellState(id, header, retry ? 'retrying' : 'saving');
        setSavingCount((count) => count + 1);
        createInFlight.current.add(id);
        try {
          const department = canonicalDepartmentName(user?.department?.name);
          const created = await contentApi.create(
            {
              contentDate: changed.contentDate,
              clientName: changed.clientName || undefined,
              department: department || 'SMM',
              platform: changed.platform,
              topic: changed.topic,
            },
            row.createRequestId
          );
          const saved = recordFromItem(created);
          setRows((old) =>
            old.map((candidate) =>
              candidate.id === id
                ? {
                    id: created.id,
                    record: saved,
                    baseline: { ...saved },
                    isNew: false,
                    department: created.department,
                  }
                : candidate
            )
          );
          setSelectedCell((selected) =>
            selected?.id === id ? { ...selected, id: created.id } : selected
          );
          setCellState(created.id, header, 'saved');
          setError('');
        } catch (saveError) {
          setCellState(id, header, 'failed');
          setError(errorMessage(saveError));
        } finally {
          createInFlight.current.delete(id);
          setSavingCount((count) => Math.max(0, count - 1));
        }
        return;
      }

      setCellState(id, header, retry ? 'retrying' : 'saving');
      setSavingCount((count) => count + 1);
      cellInFlight.current.add(key);
      try {
        await enqueueRowSave(id, async () => {
          const payload = {
            [API_FIELD_FOR_HEADER[header]]:
              (header === 'Client' ? targetValue : value) || null,
          };
          const saved = await contentApi.update(id, payload);
          const normalized = recordFromItem(saved);
          const savedValue =
            normalized[field] ?? (header === 'Client' ? '' : value);
          setRows((old) =>
            old.map((candidate) =>
              candidate.id !== id
                ? candidate
                : {
                    ...candidate,
                    record: { ...candidate.record, [field]: savedValue },
                    baseline: { ...candidate.baseline, [field]: savedValue },
                  }
            )
          );
        });
        setCellState(id, header, 'saved');
        setError('');
      } catch (saveError) {
        setCellState(id, header, 'failed');
        setError(errorMessage(saveError));
      } finally {
        cellInFlight.current.delete(key);
        setSavingCount((count) => Math.max(0, count - 1));
      }
    },
    [rows, canManage, user?.department?.name, enqueueRowSave]
  );

  const addRow = () => {
    if (!canCreate || loading || savingCount) return;
    const id = `new-${Date.now()}`;
    const record = {
      id: '',
      contentDate: new Date().toISOString().slice(0, 10),
      clientName: '',
      platform: '',
      topic: '',
    };
    setRows((old) => [
      ...old,
      {
        id,
        record,
        baseline: {},
        isNew: true,
        createRequestId: newRequestId(),
        department: canonicalDepartmentName(user?.department?.name) || 'SMM',
      },
    ]);
    setSelectedCell({ id, header: 'Content Date' });
    setEditingCell({ id, header: 'Content Date' });
  };

  const deleteSelected = async () => {
    const selected =
      selectedCell && rows.find((row) => row.id === selectedCell.id);
    if (!canDelete || !selected || loading || savingCount) return;
    const changed =
      selected.isNew ||
      Object.keys(selected.record).some(
        (field) => selected.record[field] !== selected.baseline[field]
      );
    if (
      !window.confirm(
        `Delete this row${changed ? ' and discard its unsaved edits' : ''}? This removes the record from the Content Calendar sheet.`
      )
    )
      return;
    if (selected.isNew) {
      setRows((old) => old.filter((row) => row.id !== selected.id));
      setSelectedCell(null);
      setEditingCell(null);
      return;
    }
    setSavingCount((count) => count + 1);
    setError('');
    try {
      await contentApi.remove(selected.id);
      setRows((old) => old.filter((row) => row.id !== selected.id));
      setSelectedCell(null);
      setEditingCell(null);
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    } finally {
      setSavingCount((count) => Math.max(0, count - 1));
    }
  };

  const refresh = () => {
    if (
      dirty &&
      !window.confirm(
        'Discard unsaved cell changes and refresh from Google Sheets?'
      )
    )
      return;
    load(true);
  };

  const verifySheetsConnection = async () => {
    setSheetCheck({
      state: 'checking',
      message:
        'Checking the configured Apps Script deployment and Content Calendar headers…',
    });
    try {
      const result = await contentApi.syncStatus();
      const diagnostic = result.diagnostic || {};
      setSheetCheck({
        state: 'connected',
        message: `Connected to ${diagnostic.sheet || 'the configured spreadsheet'}; Apps Script validated ${diagnostic.headers?.length || 0} header columns.`,
      });
    } catch (checkError) {
      setSheetCheck({
        state: 'failed',
        message:
          checkError?.response?.data?.message ||
          checkError?.message ||
          'Could not verify the Google Sheets connection.',
      });
    }
  };

  const focusCell = (rowIndex, columnIndex) => {
    const row =
      visibleRows[Math.max(0, Math.min(visibleRows.length - 1, rowIndex))];
    const header =
      SHEET_HEADERS[
        Math.max(0, Math.min(SHEET_HEADERS.length - 1, columnIndex))
      ];
    if (!row || !header) return;
    setSelectedCell({ id: row.id, header });
    setEditingCell(null);
    requestAnimationFrame(() =>
      gridRef.current
        ?.querySelector(`[data-row="${rowIndex}"][data-col="${columnIndex}"]`)
        ?.focus()
    );
  };

  const onGridKeyDown = (event, rowIndex, columnIndex, row, header) => {
    if (event.target.matches('input, select')) {
      if (event.key === 'Escape') {
        event.preventDefault();
        const field = FIELD_FOR_HEADER[header];
        setRows((old) =>
          old.map((candidate) =>
            candidate.id === row.id
              ? {
                  ...candidate,
                  record: {
                    ...candidate.record,
                    [field]: candidate.baseline[field] ?? '',
                  },
                }
              : candidate
          )
        );
        setEditingCell(null);
      } else if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const value = event.target.value;
        setEditingCell(null);
        saveCell(row.id, header, header === 'Client' ? value : value);
        focusCell(
          rowIndex + (event.key === 'Enter' ? 1 : 0),
          columnIndex + (event.key === 'Tab' ? 1 : 0)
        );
      }
      return;
    }
    if (event.key === 'Enter' || event.key === 'F2') {
      if (header !== 'ID' && canManage) {
        event.preventDefault();
        setEditingCell({ id: row.id, header });
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusCell(rowIndex - 1, columnIndex);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusCell(rowIndex + 1, columnIndex);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusCell(rowIndex, columnIndex - 1);
    } else if (event.key === 'ArrowRight' || event.key === 'Tab') {
      event.preventDefault();
      focusCell(rowIndex, columnIndex + 1);
    } else if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      canManage &&
      header !== 'ID'
    ) {
      setEditingCell({ id: row.id, header, initial: event.key });
    }
  };

  const updateDraft = (id, header, value) => {
    const field = FIELD_FOR_HEADER[header];
    setRows((old) =>
      old.map((row) =>
        row.id !== id
          ? row
          : {
              ...row,
              record: { ...row.record, [field]: value },
            }
      )
    );
  };

  const resizeStart = (event, header) => {
    event.preventDefault();
    event.stopPropagation();
    resizeState.current = { header, x: event.clientX, width: widths[header] };
    const move = (moveEvent) => {
      if (!resizeState.current) return;
      const nextWidth = Math.max(
        72,
        resizeState.current.width + moveEvent.clientX - resizeState.current.x
      );
      setWidths((old) => ({ ...old, [header]: nextWidth }));
    };
    const up = () => {
      resizeState.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const cellValue = (row, header) => {
    const field = FIELD_FOR_HEADER[header];
    return header === 'Content Date'
      ? formatDate(row.record[field])
      : (row.record[field] ?? '');
  };
  const currentSaveState = savingCount
    ? Object.values(cellStates).includes('retrying')
      ? 'Retrying…'
      : 'Saving…'
    : Object.values(cellStates).includes('failed')
      ? 'Save failed — retry the edited cell'
      : dirty
        ? 'Unsaved changes'
        : 'Saved';
  const syncStateLabel =
    syncStatus === 'refreshing'
      ? 'Refreshing CRM data…'
      : syncStatus === 'loading'
        ? 'Loading…'
        : syncStatus === 'stale'
          ? 'Sync failed — showing saved CRM data'
          : syncStatus === 'failed'
            ? 'CRM refresh failed'
            : syncStatus === 'success'
              ? 'Loaded from CRM'
              : '';

  return (
    <main className="page content-sheet-page">
      <div className="page-header content-sheet-heading">
        <div>
          <h1>Content Calendar Sheet View</h1>
          <p>CRM sheet view · {sheetName}</p>
        </div>
      </div>
      <ContentCalendarSubnav />

      <div
        className="content-sheet-toolbar"
        role="toolbar"
        aria-label="Content calendar toolbar"
      >
        {canCreate && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={addRow}
            disabled={loading || savingCount > 0}
          >
            <Plus size={14} /> Add Row
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={deleteSelected}
            disabled={!selectedCell || loading || savingCount > 0}
          >
            <Trash2 size={14} /> Delete Selected Row
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm"
          onClick={refresh}
          disabled={loading || savingCount > 0}
        >
          <RefreshCw size={14} /> Refresh CRM
        </button>
        {hasRole('admin') && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={verifySheetsConnection}
            disabled={sheetCheck.state === 'checking'}
          >
            <Search size={14} />
            {sheetCheck.state === 'checking'
              ? 'Verifying Sheets…'
              : 'Verify Sheets connection'}
          </button>
        )}
        <label className="content-sheet-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search ID, client, platform, topic"
            aria-label="Search ID, client, platform, or topic"
          />
        </label>
        <span
          className={`content-sheet-save-state ${currentSaveState.startsWith('Save failed') ? 'is-error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {loading ? 'Loading…' : currentSaveState}
        </span>
        <span
          className={`content-sheet-save-state ${syncStatus === 'stale' || syncStatus === 'failed' ? 'is-error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {syncStateLabel}
        </span>
      </div>

      {error && (
        <div className="alert alert-error content-sheet-error" role="alert">
          {error}
        </div>
      )}
      {syncWarning && (
        <div className="alert alert-warning content-sheet-error" role="status">
          {syncWarning}
        </div>
      )}
      {sheetCheck.message && (
        <div
          className={`alert ${sheetCheck.state === 'connected' ? 'alert-success' : sheetCheck.state === 'failed' ? 'alert-error' : 'alert-info'}`}
          role="status"
          aria-live="polite"
        >
          {sheetCheck.message}
        </div>
      )}

      <div
        className="content-sheet-grid-scroll"
        aria-busy={loading}
        ref={gridRef}
      >
        <table
          className="content-sheet-grid"
          onCopy={(event) => {
            if (!selectedCell) return;
            const row = rows.find(
              (candidate) => candidate.id === selectedCell.id
            );
            if (row) {
              event.clipboardData.setData(
                'text/plain',
                String(row.record[FIELD_FOR_HEADER[selectedCell.header]] ?? '')
              );
              event.preventDefault();
            }
          }}
          onPaste={(event) => {
            if (!selectedCell) return;
            const row = rows.find(
              (candidate) => candidate.id === selectedCell.id
            );
            if (!row || selectedCell.header === 'ID' || !canManage) return;
            event.preventDefault();
            const value = event.clipboardData
              .getData('text/plain')
              .split('\t')[0]
              .split(/\r?\n/)[0];
            const pasted =
              selectedCell.header === 'Content Date'
                ? parsePastedDate(value)
                : value;
            updateDraft(row.id, selectedCell.header, pasted);
            saveCell(row.id, selectedCell.header, pasted);
          }}
        >
          <colgroup>
            <col className="content-sheet-row-col" />
            {SHEET_HEADERS.map((header) => (
              <col
                key={header}
                style={{ width: widths[header], minWidth: widths[header] }}
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="content-sheet-row-number" aria-label="Row number">
                #
              </th>
              {SHEET_HEADERS.map((header, index) => (
                <th
                  key={header}
                  style={{ width: widths[header], minWidth: widths[header] }}
                >
                  <button
                    type="button"
                    className="content-sheet-sort"
                    onClick={() =>
                      setSort((old) =>
                        old.header === header
                          ? {
                              header,
                              direction:
                                old.direction === 'asc' ? 'desc' : 'asc',
                            }
                          : { header, direction: 'asc' }
                      )
                    }
                    aria-label={`Sort by ${header}`}
                  >
                    <small>{String.fromCharCode(65 + index)}</small>
                    <span>{header}</span>
                    <span className="content-sheet-sort-indicator">
                      {sort.header === header
                        ? sort.direction === 'asc'
                          ? '↑'
                          : '↓'
                        : ''}
                    </span>
                  </button>
                  <span
                    className="content-sheet-resizer"
                    onPointerDown={(event) => resizeStart(event, header)}
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`Resize ${header} column`}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, rowIndex) => (
              <tr key={row.id} className={row.isNew ? 'is-new' : ''}>
                <th scope="row" className="content-sheet-row-number">
                  {rowIndex + 2}
                </th>
                {SHEET_HEADERS.map((header, columnIndex) => {
                  const selected =
                    selectedCell?.id === row.id &&
                    selectedCell?.header === header;
                  const editing =
                    editingCell?.id === row.id &&
                    editingCell?.header === header;
                  const cellKey = keyFor(row.id, header);
                  const state = cellStates[cellKey];
                  const value = row.record[FIELD_FOR_HEADER[header]] ?? '';
                  const editable = canManage && header !== 'ID';
                  return (
                    <td
                      key={header}
                      data-row={rowIndex}
                      data-col={columnIndex}
                      tabIndex={selected ? 0 : -1}
                      className={`${selected ? 'is-selected' : ''}${state === 'failed' ? ' has-error' : ''}${state === 'saving' || state === 'retrying' ? ' is-saving' : ''}`}
                      onClick={(event) => {
                        if (event.target.closest('input')) return;
                        setSelectedCell({ id: row.id, header });
                        event.currentTarget.focus();
                        if (
                          editable &&
                          state !== 'saving' &&
                          state !== 'retrying'
                        )
                          setEditingCell({ id: row.id, header });
                      }}
                      onKeyDown={(event) =>
                        onGridKeyDown(event, rowIndex, columnIndex, row, header)
                      }
                      aria-selected={selected}
                    >
                      {editing && editable ? (
                        <input
                          autoFocus
                          disabled={savingCount > 0}
                          className="content-sheet-cell-editor"
                          type={header === 'Content Date' ? 'date' : 'text'}
                          maxLength={
                            header === 'Client'
                              ? 150
                              : header === 'Platform'
                                ? 50
                                : header === 'Topic'
                                  ? 200
                                  : undefined
                          }
                          value={
                            editingCell.initial &&
                            value === row.baseline[FIELD_FOR_HEADER[header]]
                              ? editingCell.initial
                              : value
                          }
                          onChange={(event) =>
                            updateDraft(row.id, header, event.target.value)
                          }
                          onBlur={(event) => {
                            setEditingCell(null);
                            saveCell(row.id, header, event.target.value);
                          }}
                          aria-label={`${header}, row ${rowIndex + 2}`}
                        />
                      ) : (
                        <span
                          className="content-sheet-cell-value"
                          title={
                            header === 'Content Date'
                              ? formatDate(value)
                              : String(
                                  header === 'Client'
                                    ? row.record.clientName
                                    : value
                                )
                          }
                        >
                          {header === 'Content Date'
                            ? formatDate(value)
                            : header === 'Client'
                              ? row.record.clientName
                              : String(value || '')}
                        </span>
                      )}
                      {state === 'failed' && (
                        <button
                          type="button"
                          className="content-sheet-retry"
                          onClick={(event) => {
                            event.stopPropagation();
                            saveCell(row.id, header, value, true);
                          }}
                        >
                          Retry
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!loading && !error && visibleRows.length === 0 && (
              <tr>
                <td
                  className="content-sheet-empty"
                  colSpan={SHEET_HEADERS.length + 1}
                >
                  {rows.length
                    ? 'No records match your search.'
                    : `${sheetName} is empty. Add a row to begin.`}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {!canManage && (
        <p className="content-sheet-hint">
          You can view this calendar. Editing is available to authorized content
          managers.
        </p>
      )}
    </main>
  );
}
