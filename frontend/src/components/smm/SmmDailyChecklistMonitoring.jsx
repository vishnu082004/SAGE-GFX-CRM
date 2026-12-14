import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock3, Search } from 'lucide-react';

export default function SmmDailyChecklistMonitoring({ dailyChecklists = {}, date, onInspectChecklist }) {
  const [search, setSearch] = useState('');
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  const clients = useMemo(() => {
    const list = dailyChecklists?.clients || [];
    const q = search.trim().toLowerCase();
    return list.filter((client) => {
      if (q && !client.name.toLowerCase().includes(q)) return false;
      if (onlyIncomplete && client.checklistStatus === 'completed') return false;
      return true;
    });
  }, [dailyChecklists, search, onlyIncomplete]);

  return (
    <div className="smm-checklist-monitoring">
      <div className="smm-subhead">
        <div>
          <h3>Daily SMM Checklist Progress ({dailyChecklists?.date || date})</h3>
          <p className="muted">
            {dailyChecklists?.completedClients ?? 0} completed ·{' '}
            {dailyChecklists?.inProgressClients ?? 0} in progress ·{' '}
            {dailyChecklists?.pendingClients ?? 0} pending ({dailyChecklists?.averageProgress ?? 0}% avg)
          </p>
        </div>
        <div className="smm-subhead-tools">
          <label className="editor-search">
            <Search size={14} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search client checklist..." />
          </label>
          <label className="smm-toggle-check">
            <input
              type="checkbox"
              checked={onlyIncomplete}
              onChange={(e) => setOnlyIncomplete(e.target.checked)}
            />
            <span>Incomplete only</span>
          </label>
        </div>
      </div>

      {!clients.length ? (
        <div className="empty">
          {onlyIncomplete ? 'All active clients have completed today’s 5 checklist activities.' : 'No client checklists match your filter.'}
        </div>
      ) : (
        <div className="smm-checklist-monitor-grid">
          {clients.map((client) => (
            <article key={client.id} className="smm-checklist-card">
              <header className="smm-checklist-card-head">
                <div>
                  <Link to={`/clients/${client.id}`} className="link"><strong>{client.name}</strong></Link>
                  <small>{client.completedActivities} / {client.totalActivities} activities · {client.completedItems}/{client.totalItems} items</small>
                </div>
                <span className={`daily-smm-state ${client.checklistStatus}`}>
                  {client.checklistStatus === 'completed' ? <CheckCircle2 size={12} /> : <Clock3 size={12} />}
                  {' '}
                  {client.dailyProgress}%
                </span>
              </header>

              <div className="daily-smm-progress-track">
                <span style={{ width: `${client.dailyProgress ?? 0}%` }} />
              </div>

              <div className="smm-activity-pills">
                {(client.activities || []).map((act) => (
                  <span
                    key={act.key}
                    className={`smm-activity-pill status-${act.status}`}
                    title={`${act.name}: ${act.completed}/${act.total}`}
                  >
                    {act.name} ({act.completed}/{act.total})
                  </span>
                ))}
              </div>

              <footer className="smm-checklist-card-foot">
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  onClick={() => onInspectChecklist?.(client)}
                >
                  Inspect 15-Item Checklist
                </button>
                <Link to={`/tasks/daily-smm/${client.id}?date=${dailyChecklists?.date || date || ''}`} className="link small-link">
                  Full view <ArrowRight size={12} />
                </Link>
              </footer>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
