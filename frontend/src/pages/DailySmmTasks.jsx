import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  RefreshCw,
  Save,
  Search,
} from 'lucide-react';
import tasksApi from '../services/tasksApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import { formatDateTime } from '../utils/format';

const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const prettyDate = (value) =>
  value
    ? new Date(`${value}T12:00:00`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';
const initials = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase() || '?';

export default function DailySmmTasks() {
  const { clientId } = useParams();
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const [searchParams, setSearchParams] = useSearchParams();
  const [date, setDate] = useState(searchParams.get('date') || localDate());
  const [clients, setClients] = useState([]);
  const [checklist, setChecklist] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const paramDate = searchParams.get('date');
    if (paramDate && paramDate !== date) setDate(paramDate);
  }, [searchParams, date]);

  function onDateChange(nextDate) {
    setDate(nextDate);
    const next = new URLSearchParams(searchParams);
    if (nextDate) next.set('date', nextDate);
    else next.delete('date');
    setSearchParams(next, { replace: true });
    setNotice('');
  }

  useEffect(() => {
    let alive = true;
    setBusy(true);
    setError('');
    if (clientId) {
      setChecklist(null);
      Promise.all([
        tasksApi.dailySmmChecklist(clientId, date),
        tasksApi.dailySmmClients(date).catch(() => ({ clients: [] })),
      ])
        .then(([result, listRes]) => {
          if (!alive) return;
          setChecklist(result);
          setClients(listRes?.clients || []);
        })
        .catch((e) => {
          if (alive)
            setError(apiErrorMessage(e, 'Could not load this daily checklist'));
        })
        .finally(() => {
          if (alive) setBusy(false);
        });
    } else {
      tasksApi
        .dailySmmClients(date)
        .then((result) => {
          if (alive) setClients(result.clients || []);
        })
        .catch((e) => {
          if (alive) setError(apiErrorMessage(e, 'Could not load SMM clients'));
        })
        .finally(() => {
          if (alive) setBusy(false);
        });
    }
    return () => {
      alive = false;
    };
  }, [clientId, date]);

  const summary = useMemo(() => {
    const activities = checklist?.activities || [];
    const total = activities.reduce(
      (sum, activity) => sum + activity.items.length,
      0
    );
    const complete = activities.reduce(
      (sum, activity) =>
        sum + activity.items.filter((item) => item.completed).length,
      0
    );
    const completedActivities = activities.filter(
      (activity) =>
        activity.items.length && activity.items.every((item) => item.completed)
    ).length;
    return {
      total,
      complete,
      pending: total - complete,
      completedActivities,
      progress: Math.round((completedActivities * 100) / 5),
    };
  }, [checklist]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((client) => {
      if (q && !client.name.toLowerCase().includes(q)) return false;
      if (statusFilter === 'completed' && client.status !== 'completed')
        return false;
      if (statusFilter === 'incomplete' && client.status === 'completed')
        return false;
      return true;
    });
  }, [clients, search, statusFilter]);

  function toggleItem(activityKey, itemKey) {
    setChecklist((current) => ({
      ...current,
      activities: current.activities.map((activity) =>
        activity.key !== activityKey
          ? activity
          : {
              ...activity,
              items: activity.items.map((item) =>
                item.key === itemKey
                  ? { ...item, completed: !item.completed }
                  : item
              ),
            }
      ),
    }));
    setNotice('');
  }

  async function save() {
    if (!checklist || summary.total !== 15) {
      setError('The checklist is incomplete. Reload the page and try again.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    const items = checklist.activities.flatMap((activity) =>
      activity.items.map((item) => ({
        activityKey: activity.key,
        itemKey: item.key,
        isCompleted: item.completed,
      }))
    );
    try {
      const saved = await tasksApi.saveDailySmmChecklist(clientId, date, items);
      setChecklist(saved);
      setNotice('Daily update saved.');
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not save the daily update'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="daily-smm-page">
      <div className="editor-tabs daily-smm-tabs">
        {isAdmin && (
          <Link className="editor-tab" to="/">
            Admin Overview
          </Link>
        )}
        <Link className="editor-tab" to="/tasks">
          Editor Tasks
        </Link>
        <Link className="editor-tab active" to="/tasks/daily-smm">
          Daily SMM Tasks
        </Link>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success">
          <Check size={15} /> {notice}
        </div>
      )}

      {!clientId ? (
        <>
          <header className="daily-smm-heading">
            <div>
              <h1>Daily SMM Tasks</h1>
              <p>
                Manage and monitor daily social media activities client-wise.
              </p>
            </div>
            <div className="daily-smm-date-group">
              <div className="daily-smm-date-control">
                <CalendarDays size={14} />
                <input
                  aria-label="Checklist date"
                  type="date"
                  className="input"
                  value={date}
                  onChange={(e) => onDateChange(e.target.value)}
                />
              </div>
              <span className="daily-smm-date-pill">{prettyDate(date)}</span>
            </div>
          </header>

          <div className="daily-smm-list-tools">
            <label className="editor-search">
              <Search size={14} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client..."
              />
            </label>
            <div className="daily-smm-filter-pills">
              <select
                className="select select-sm"
                aria-label="Filter checklist status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All clients ({clients.length})</option>
                <option value="incomplete">
                  Incomplete (
                  {clients.filter((c) => c.status !== 'completed').length})
                </option>
                <option value="completed">
                  Completed (
                  {clients.filter((c) => c.status === 'completed').length})
                </option>
              </select>
              <span>{clients.length} Active Clients</span>
            </div>
          </div>

          {busy && !clients.length ? (
            <div className="empty">Loading clients…</div>
          ) : (
            <div className="daily-smm-client-grid">
              {filteredClients.map((client) => (
                <Link
                  to={`/tasks/daily-smm/${client.id}?date=${date}`}
                  key={client.id}
                  className="daily-smm-client-card"
                >
                  <div className="daily-smm-client-top">
                    <span className="daily-smm-avatar">
                      {initials(client.name)}
                    </span>
                    <strong>{client.name}</strong>
                    <span className={`daily-smm-state ${client.status}`}>
                      {client.status === 'completed'
                        ? 'Completed'
                        : client.status === 'in_progress'
                          ? 'In Progress'
                          : 'Pending'}
                    </span>
                  </div>
                  <div className="daily-smm-card-progress">
                    <span>
                      {client.completedActivities} /{' '}
                      {client.totalActivities || 5} Activities ·{' '}
                      {client.completedItems ?? 0} / {client.totalItems ?? 15}{' '}
                      items
                    </span>
                    <b>{client.progress}%</b>
                  </div>
                  <div className="daily-smm-progress-track">
                    <span style={{ width: `${client.progress}%` }} />
                  </div>
                  <div className="daily-smm-card-meta">
                    <span>
                      {client.updatedBy
                        ? `Updated by ${client.updatedBy}`
                        : 'Not updated for this date'}
                    </span>
                    <span className="daily-smm-open">
                      Open Checklist <ArrowRight size={14} />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
          {!busy && !filteredClients.length && (
            <div className="empty">
              {search || statusFilter !== 'all'
                ? 'No clients match your filters.'
                : 'No active clients found.'}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="daily-smm-detail-heading">
            <div>
              <Link
                to={`/tasks/daily-smm?date=${date}`}
                className="daily-smm-back"
              >
                <ArrowLeft size={13} /> Back to Daily SMM Tasks
              </Link>
              <div className="daily-smm-title-switcher">
                <h1>
                  {checklist?.client?.name || 'Daily Checklist'} — Daily
                  Checklist
                </h1>
                {clients.length > 0 && (
                  <div
                    className="daily-smm-client-pills"
                    role="navigation"
                    aria-label="Switch client checklist"
                  >
                    {clients.map((c) => (
                      <Link
                        key={c.id}
                        to={`/tasks/daily-smm/${c.id}?date=${date}`}
                        className={`daily-smm-client-pill${String(c.id) === String(clientId) ? ' active' : ''}`}
                      >
                        {c.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              {checklist?.updatedBy && (
                <p className="daily-smm-updated-note">
                  Last saved by {checklist.updatedBy}
                  {checklist.updatedAt
                    ? ` on ${formatDateTime(checklist.updatedAt)}`
                    : ''}
                </p>
              )}
            </div>
            <div className="daily-smm-detail-actions">
              <label className="daily-smm-date-control">
                <CalendarDays size={14} />
                <input
                  aria-label="Checklist date"
                  type="date"
                  className="input"
                  value={date}
                  onChange={(e) => onDateChange(e.target.value)}
                />
              </label>
              <button
                className="btn btn-primary"
                type="button"
                onClick={save}
                disabled={saving || busy}
              >
                {saving ? (
                  <RefreshCw size={14} className="smm-spinning" />
                ) : (
                  <Save size={14} />
                )}
                {saving ? 'Saving…' : 'Save Daily Update'}
              </button>
            </div>
          </div>

          {checklist && (
            <>
              <section className="daily-smm-summary">
                <div>
                  <small>DATE</small>
                  <b>{prettyDate(checklist.date)}</b>
                </div>
                <div>
                  <small>COMPLETED ACTIVITIES</small>
                  <b>{summary.completedActivities} / 5</b>
                </div>
                <div>
                  <small>CHECKLIST ITEMS</small>
                  <b>
                    {summary.complete} / {summary.total}
                  </b>
                </div>
                <div className="daily-smm-summary-progress">
                  <div>
                    <small>DAILY PROGRESS</small>
                    <b>{summary.progress}%</b>
                  </div>
                  <div className="daily-smm-progress-track">
                    <span style={{ width: `${summary.progress}%` }} />
                  </div>
                </div>
              </section>

              {busy ? (
                <div className="empty">Loading checklist…</div>
              ) : (
                <div className="daily-smm-activity-grid">
                  {checklist.activities.map((activity) => (
                    <section className="daily-smm-activity" key={activity.key}>
                      <div className="daily-smm-activity-title">
                        <h2>
                          Activity {activity.order}: {activity.name}
                        </h2>
                        <span className={`daily-smm-state ${activity.status}`}>
                          {activity.status === 'completed'
                            ? 'Done'
                            : activity.status === 'in_progress'
                              ? 'In Progress'
                              : 'Pending'}
                        </span>
                      </div>
                      <div className="daily-smm-checks">
                        {activity.items.map((item) => (
                          <label
                            key={item.key}
                            className={`daily-smm-check ${item.completed ? 'checked' : ''}`}
                          >
                            <input
                              type="checkbox"
                              checked={item.completed}
                              onChange={() =>
                                toggleItem(activity.key, item.key)
                              }
                            />
                            <span className="daily-smm-checkbox">
                              {item.completed && <Check size={12} />}
                            </span>
                            <span>{item.name}</span>
                          </label>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
