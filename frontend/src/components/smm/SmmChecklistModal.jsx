import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, CheckCircle2, Clock3 } from 'lucide-react';
import Modal from '../Modal';
import tasksApi from '../../services/tasksApi';
import { apiErrorMessage } from '../../services/api';
import { formatDateTime } from '../../utils/format';

export default function SmmChecklistModal({ clientId, clientName, date, onClose }) {
  const [checklist, setChecklist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!clientId) return;
    let alive = true;
    setLoading(true);
    setError('');
    tasksApi.dailySmmChecklist(clientId, date)
      .then((result) => { if (alive) setChecklist(result); })
      .catch((err) => { if (alive) setError(apiErrorMessage(err, 'Could not load client daily checklist.')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [clientId, date]);

  return (
    <Modal
      title={`${checklist?.client?.name || clientName || 'Client'} — Daily SMM Checklist`}
      onClose={onClose}
      width={780}
      footer={(
        <div className="smm-modal-footer">
          <Link to={`/tasks/daily-smm/${clientId}?date=${date || ''}`} className="btn btn-primary btn-sm" onClick={onClose}>
            Open Full Checklist Page <ArrowUpRight size={14} />
          </Link>
          <button type="button" className="btn btn-sm" onClick={onClose}>Close</button>
        </div>
      )}
    >
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {loading && <div className="empty">Loading checklist…</div>}
      {!loading && checklist && (
        <div className="smm-modal-checklist">
          <div className="smm-modal-checklist-meta">
            <span><strong>Date:</strong> {checklist.date}</span>
            <span><strong>Activities:</strong> {checklist.completedActivities} / {checklist.totalActivities}</span>
            <span><strong>Items:</strong> {checklist.completedItems} / {checklist.totalItems} ({checklist.progress}%)</span>
            {checklist.updatedBy && (
              <span><strong>Last updated by:</strong> {checklist.updatedBy}{checklist.updatedAt ? ` · ${formatDateTime(checklist.updatedAt)}` : ''}</span>
            )}
          </div>
          <div className="daily-smm-activity-grid">
            {(checklist.activities || []).map((activity) => (
              <section key={activity.key} className="daily-smm-activity">
                <div className="daily-smm-activity-title">
                  <h3>Activity {activity.order}: {activity.name}</h3>
                  <span className={`daily-smm-state ${activity.status}`}>
                    {activity.status === 'completed' ? <CheckCircle2 size={12} /> : <Clock3 size={12} />}
                    {' '}
                    {activity.status === 'completed' ? 'Done' : activity.status === 'in_progress' ? 'In Progress' : 'Pending'}
                  </span>
                </div>
                <ul className="smm-readonly-items">
                  {(activity.items || []).map((item) => (
                    <li key={item.key} className={item.completed ? 'completed' : 'pending'}>
                      <span className="smm-readonly-mark">
                        {item.completed ? <Check size={12} /> : null}
                      </span>
                      <span>{item.name}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
