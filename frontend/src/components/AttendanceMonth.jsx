import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { apiErrorMessage } from '../services/api';
import { ATTENDANCE_STATUS, SESSION_STATUS } from '../constants/labels';
import {
  currentMonth,
  formatDate,
  formatMinutes,
  formatMonth,
  formatTime,
} from '../utils/format';
import Pill from './Pill';
import Stat from './Stat';
import CorrectSessionDialog from './CorrectSessionDialog';
import { Loading } from './States';

/**
 * One person's month: summary figures and a day-by-day list whose rows expand
 * into login/logout sessions. Shared by "My attendance" and the admin's
 * employee history page; `canCorrect` enables the missed-logout fix.
 */
export default function AttendanceMonth({
  fetchMonth,
  canCorrect = false,
  onLoaded,
}) {
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(() => new Set());
  const [correcting, setCorrecting] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchMonth(month);
      setData(result);
      onLoaded?.(result);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load attendance'));
    } finally {
      setLoading(false);
    }
  }, [fetchMonth, month, onLoaded]);

  useEffect(() => {
    load();
  }, [load]);

  function toggle(date) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  }

  // Future days carry no information; hide them.
  const days = (data?.days || []).filter((d) => d.status !== 'upcoming');
  const s = data?.summary;

  return (
    <div>
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <label htmlFor="att-month" style={{ fontSize: 13, fontWeight: 600 }}>
          Month
        </label>
        <input
          id="att-month"
          type="month"
          className="input"
          style={{ width: 'auto', minWidth: 0 }}
          value={month}
          max={currentMonth()}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
        {loading && <Loading />}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {s && (
        <div className="stats">
          <Stat value={s.presentDays} label="Days present" />
          <Stat
            value={s.absentDays}
            label="Days absent"
            warn={s.absentDays > 0}
          />
          <Stat value={formatMinutes(s.totalMinutes)} label="Total worked" />
          <Stat
            value={formatMinutes(s.averageMinutesPerDay)}
            label="Average per day"
          />
          <Stat
            value={s.missedLogouts}
            label="Missed logouts"
            warn={s.missedLogouts > 0}
          />
        </div>
      )}

      {data && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 28 }} aria-label="Expand" />
                <th>Date</th>
                <th>Status</th>
                <th>First login</th>
                <th>Last logout</th>
                <th>Worked</th>
                <th>Sessions</th>
              </tr>
            </thead>
            <tbody>
              {days.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    No attendance for {formatMonth(month)}.
                  </td>
                </tr>
              )}
              {days.map((d) => {
                const open = expanded.has(d.date);
                const hasSessions = d.sessions.length > 0;
                return (
                  <React.Fragment key={d.date}>
                    <tr
                      onClick={hasSessions ? () => toggle(d.date) : undefined}
                      style={hasSessions ? { cursor: 'pointer' } : undefined}
                      className={
                        d.status === 'missed_logout' ? 'row-warning' : ''
                      }
                    >
                      <td>
                        {hasSessions &&
                          (open ? (
                            <ChevronDown size={14} />
                          ) : (
                            <ChevronRight size={14} />
                          ))}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {formatDate(d.date)}
                        <div className="muted" style={{ fontSize: 12 }}>
                          {new Date(`${d.date}T00:00:00`).toLocaleDateString(
                            undefined,
                            { weekday: 'short' }
                          )}
                        </div>
                      </td>
                      <td>
                        <Pill map={ATTENDANCE_STATUS} value={d.status} />
                      </td>
                      <td>{formatTime(d.firstLoginAt)}</td>
                      <td>
                        {d.status === 'active' ? (
                          <span className="muted">In session</span>
                        ) : (
                          formatTime(d.lastLogoutAt)
                        )}
                      </td>
                      <td>
                        {d.sessionCount ? formatMinutes(d.workedMinutes) : '—'}
                      </td>
                      <td>{d.sessionCount || '—'}</td>
                    </tr>
                    {open && (
                      <tr className="subrow">
                        <td />
                        <td colSpan={6}>
                          <SessionList
                            sessions={d.sessions}
                            canCorrect={canCorrect}
                            onCorrect={setCorrecting}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {days.some((d) => d.sessionCount > 1) && (
        <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
          Worked time counts overlapping sessions (for example, logged in on two
          devices) only once.
        </p>
      )}

      {correcting && (
        <CorrectSessionDialog
          session={correcting}
          employeeName={data?.user?.name}
          onClose={() => setCorrecting(null)}
          onSaved={() => {
            setCorrecting(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function SessionList({ sessions, canCorrect, onCorrect }) {
  return (
    <ul className="list-plain" style={{ fontSize: 13 }}>
      {sessions.map((s) => (
        <li
          key={s.id}
          style={{
            display: 'flex',
            gap: 12,
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ minWidth: 150 }}>
            {formatTime(s.loginAt)} →{' '}
            {s.logoutAt ? formatTime(s.logoutAt) : 'still logged in'}
          </span>
          <span style={{ minWidth: 60 }}>
            {s.durationMinutes !== null
              ? formatMinutes(s.durationMinutes)
              : '—'}
          </span>
          <Pill map={SESSION_STATUS} value={s.sessionStatus} />
          {s.notes && (
            <span className="muted" style={{ flexBasis: '100%', fontSize: 12 }}>
              {s.notes}
            </span>
          )}
          {canCorrect && s.sessionStatus !== 'open' && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                onCorrect(s);
              }}
            >
              Correct logout
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
