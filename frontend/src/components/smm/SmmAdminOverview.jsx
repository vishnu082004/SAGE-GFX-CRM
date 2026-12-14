import React from 'react';
import {
  Activity,
  AlertTriangle,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileCheck,
  ListChecks,
  Loader,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';

const CARDS = [
  { key: 'totalSmmEmployees', label: 'Total SMM Employees', icon: Users, tone: 'neutral' },
  { key: 'activeSmmEmployees', label: 'Active SMM Employees', icon: UserCheck, tone: 'success' },
  { key: 'totalSmmClients', label: 'Total SMM Clients', icon: Briefcase, tone: 'info' },
  { key: 'totalAssignedTasks', label: 'Assigned SMM Tasks', icon: ListChecks, tone: 'neutral' },
  { key: 'pendingTasks', label: 'Pending Tasks', icon: Clock3, tone: 'warning' },
  { key: 'inProgressTasks', label: 'In Progress Tasks', icon: Loader, tone: 'info' },
  { key: 'completedTasks', label: 'Completed Tasks', icon: CheckCircle2, tone: 'success' },
  { key: 'overdueTasks', label: 'Overdue Tasks', icon: AlertTriangle, tone: 'danger' },
  { key: 'pendingContentApprovals', label: 'Pending Content Approvals', icon: FileCheck, tone: 'warning' },
  { key: 'contentInProduction', label: 'Content In Production', icon: Sparkles, tone: 'info' },
  { key: 'scheduledPosts', label: 'Scheduled Posts', icon: CalendarCheck, tone: 'accent' },
  { key: 'completedDailyActivities', label: 'Completed Daily Activities', icon: ClipboardCheck, tone: 'success', suffixKey: 'totalDailyActivities' },
];

export default function SmmAdminOverview({ overview = {}, loading = false, onSelectTab }) {
  const handleCardClick = (key) => {
    if (!onSelectTab) return;
    if (key.includes('Employee')) onSelectTab('team');
    else if (key.includes('Client') || key.includes('Daily')) onSelectTab('checklists');
    else if (key.includes('Content') || key.includes('Scheduled')) onSelectTab('content');
    else if (key.includes('Task')) onSelectTab('tasks');
  };

  return (
    <div className="smm-admin-kpi-grid" role="region" aria-label="SMM department overview">
      {CARDS.map(({ key, label, icon: Icon, tone, suffixKey }) => {
        const value = overview?.[key] ?? 0;
        const suffixValue = suffixKey ? overview?.[suffixKey] : null;
        return (
          <button
            type="button"
            key={key}
            className={`smm-admin-kpi-card tone-${tone}`}
            onClick={() => handleCardClick(key)}
          >
            <div className="smm-admin-kpi-top">
              <span>{label}</span>
              <Icon size={15} aria-hidden="true" />
            </div>
            <strong>
              {loading ? '—' : value}
              {!loading && suffixValue !== null && suffixValue !== undefined ? (
                <small> / {suffixValue}</small>
              ) : null}
            </strong>
          </button>
        );
      })}
      {typeof overview?.dailyChecklistProgress === 'number' && (
        <div className="smm-admin-progress-banner">
          <div className="smm-admin-progress-meta">
            <Activity size={15} aria-hidden="true" />
            <span>Daily SMM Checklist Completion Across Active Clients</span>
            <strong>{overview.dailyChecklistProgress}%</strong>
          </div>
          <div className="daily-smm-progress-track">
            <span style={{ width: `${overview.dailyChecklistProgress}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}
