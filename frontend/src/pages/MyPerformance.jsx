import React, { useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';

import reportsApi from '../services/reportsApi';
import { apiErrorMessage } from '../services/api';
import { currentMonth, formatDate, formatDateTime } from '../utils/format';
import { TASK_STATUS } from '../constants/labels';
import Pill from '../components/Pill';
import Stat from '../components/Stat';

const timingLabels = {
  early: 'Early',
  on_time: 'On time',
  late: 'Late',
  overdue_open: 'Overdue',
  open: 'Not completed',
  in_progress: 'In progress',
  no_deadline: 'No deadline',
  completed: 'Completed',
};

function timingNote(task) {
  if (task.timing !== 'early' && task.timing !== 'late') return '';
  const minutes = task.timingMinutes || 0;
  const duration =
    minutes >= 2880
      ? `${(minutes / 1440).toFixed(1)} days`
      : minutes >= 60
        ? `${(minutes / 60).toFixed(1)} hours`
        : `${minutes} minutes`;
  return `${duration} ${task.timing}`;
}

export default function MyPerformance() {
  const [month, setMonth] = useState(currentMonth());
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    reportsApi
      .myPerformance({ month })
      .then((result) => {
        if (!cancelled) setReport(result);
      })
      .catch((e) => {
        if (!cancelled) {
          setReport(null);
          setError(apiErrorMessage(e, 'Could not load your performance'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [month]);

  const employee = report?.employee;
  const timing = employee || {};
  return (
    <div className="page my-performance-page">
      <div className="page-head">
        <div>
          <h1>My performance</h1>
          <p className="muted">
            Review your monthly task completion and deadline timing.
          </p>
        </div>
        <input
          type="month"
          className="input my-performance-month"
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
          aria-label="Performance month"
        />
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {loading && (
        <p className="muted" role="status">
          Loading your monthly performance…
        </p>
      )}
      {employee && (
        <>
          <section className="my-performance-score-card">
            <div>
              <span className="my-performance-eyebrow">
                {report.period.label}
              </span>
              <h2>{employee.employee.name}</h2>
              <p>
                {employee.employee.department || 'No team assigned'}
                {employee.employee.designation
                  ? ` · ${employee.employee.designation}`
                  : ''}
              </p>
            </div>
            <div className="my-performance-score">
              <strong>{employee.score}</strong>
              <span>out of 100</span>
            </div>
          </section>

          <div className="stats my-performance-stats">
            <Stat
              value={`${employee.completed} / ${employee.total}`}
              label="Tasks completed"
            />
            <Stat
              value={employee.completionRate + '%'}
              label="Completion rate"
            />
            <Stat value={employee.early} label="Completed early" />
            <Stat value={employee.onTime} label="Completed on time" />
            <Stat
              value={employee.late}
              label="Completed late"
              warn={employee.late > 0}
            />
            <Stat
              value={employee.overdueOpen}
              label="Overdue and open"
              warn={employee.overdueOpen > 0}
            />
          </div>

          <section className="card my-performance-panel">
            <header className="card-head">
              <div>
                <h2>My tasks · {report.period.label}</h2>
                <p className="muted">
                  Due dates and completion times determine the timing result for
                  each task.
                </p>
              </div>
            </header>
            {employee.tasks.length === 0 ? (
              <div className="empty">
                No tasks were assigned to you for this month.
              </div>
            ) : (
              <div className="card-body my-performance-table-body">
                <div className="table-wrap">
                  <table className="table my-performance-table">
                    <thead>
                      <tr>
                        <th>Task</th>
                        <th>Status</th>
                        <th>Due date and time</th>
                        <th>Completed</th>
                        <th>Timing</th>
                        <th>Client / project</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employee.tasks.map((task) => (
                        <tr key={task.id}>
                          <td>
                            <strong>{task.title}</strong>
                            {task.taskCode && (
                              <span className="muted my-performance-task-code">
                                {task.taskCode}
                              </span>
                            )}
                          </td>
                          <td>
                            <Pill map={TASK_STATUS} value={task.status} />
                          </td>
                          <td>
                            {task.dueDate ? (
                              `${formatDate(task.dueDate)}${task.dueTime ? ` · ${task.dueTime}` : ''}`
                            ) : (
                              <span className="muted">No deadline</span>
                            )}
                          </td>
                          <td>
                            {task.completedAt ? (
                              formatDateTime(task.completedAt)
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                          <td>
                            <strong
                              className={
                                task.timing === 'late' ||
                                task.timing === 'overdue_open'
                                  ? 'overdue-text'
                                  : ''
                              }
                            >
                              {timingLabels[task.timing] || task.timing}
                            </strong>
                            {timingNote(task) && (
                              <span className="muted my-performance-timing-note">
                                {timingNote(task)}
                              </span>
                            )}
                          </td>
                          <td>
                            {[task.client, task.project]
                              .filter(Boolean)
                              .join(' · ') || <span className="muted">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <section className="card my-performance-explainer">
            <div className="card-body">
              <Clock3 size={18} aria-hidden="true" />
              <div>
                <strong>How your score is calculated</strong>
                <p className="muted">
                  60% is based on the percentage of assigned tasks completed.
                  40% is based on timeliness: early and on-time tasks earn full
                  timing credit; late completions and overdue unfinished tasks
                  reduce it. Canceled tasks are excluded. Tasks without a
                  deadline do not count toward timing.
                </p>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
