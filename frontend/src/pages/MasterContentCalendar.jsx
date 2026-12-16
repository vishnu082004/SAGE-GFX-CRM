import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  ExternalLink,
  Eye,
  KanbanSquare,
  LayoutGrid,
  ListFilter,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';

import contentApi from '../services/contentApi';
import ContentForm from '../components/content/ContentForm';
import ContentCalendarSubnav from '../components/content/ContentCalendarSubnav';
import Modal from '../components/Modal';
import { Loading } from '../components/States';
import useAuth from '../hooks/useAuth';
import { safeHttpUrl } from '../utils/format';
import { CONTENT_CALENDAR_DEPARTMENTS } from '../constants/contentDepartments';

const PRODUCTION_STATUSES = [
  'planning',
  'in_production',
  'smm_review',
  'revision_requested',
  'approved',
  'completed',
  'published',
  'cancelled',
];
const KANBAN_STATUSES = [
  'planning',
  'in_production',
  'smm_review',
  'revision_requested',
  'completed',
];
const APPROVAL_STATUSES = [
  'not_sent',
  'pending',
  'pending_client_response',
  'resubmitted',
  'changes_requested',
  'approved',
  'rejected',
  'final_approved',
];
const PUBLISHING_STATUSES = [
  'not_scheduled',
  'scheduled',
  'publishing_failed',
  'published',
  'cancelled',
];
const TABLE_COLUMNS = [
  ['id', '#'],
  ['topic', 'Topic & Caption'],
  ['clientName', 'Client'],
  ['campaign', 'Campaign'],
  ['department', 'Department'],
  ['assignedTo', 'Assigned Employee'],
  ['contentType', 'Content Type'],
  ['platform', 'Platform'],
  ['contentDate', 'Publish Date'],
  ['dueDate', 'Due Date'],
  ['priority', 'Priority'],
  ['status', 'Production'],
  ['approvalStatus', 'Approval'],
  ['publishingStatus', 'Publishing Status'],
];
const PENDING_APPROVALS = [
  'pending',
  'pending_client_response',
  'resubmitted',
  'changes_requested',
];
const CALENDAR_VIEWS = ['month', 'week', 'day', 'table', 'kanban'];
const EMPTY_FILTERS = {
  client: '',
  department: '',
  employee: '',
  contentType: '',
  platform: '',
  campaign: '',
  contentFrom: '',
  contentTo: '',
  dueFrom: '',
  dueTo: '',
  priority: '',
  publishing: '',
  status: '',
  approval: '',
  overdue: false,
  pendingOnly: false,
  search: '',
};

const dateKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const today = () => dateKey(new Date());
const monthKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
const parseDate = (value) =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00`) : null;
const dateText = (
  value,
  options = { month: 'short', day: 'numeric', year: 'numeric' }
) => {
  const date = parseDate(value);
  return date && !Number.isNaN(date.valueOf())
    ? date.toLocaleDateString(undefined, options)
    : 'No date';
};
const label = (value) =>
  String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
const productionLabel = (value) =>
  ({
    planning: 'Not started',
    in_production: 'In progress',
    smm_review: 'Internal review',
    final_review: 'Internal review',
    revision_requested: 'Revision required',
    approved: 'Completed',
    completed: 'Completed',
  })[value] || label(value);
const approvalLabel = (value) =>
  ({
    not_sent: 'Not submitted',
    pending: 'Pending internal approval',
    pending_client_response: 'Pending client approval',
    resubmitted: 'Pending client approval · resubmitted',
    changes_requested: 'Revision requested',
    final_approved: 'Approved',
  })[value] || label(value);
const isOverdue = (item) =>
  !!item.dueDate &&
  item.dueDate < today() &&
  !['approved', 'completed', 'published', 'cancelled'].includes(item.status);
const productionGroup = (status) =>
  ({
    plan_review: 'planning',
    plan_changes_requested: 'revision_requested',
    plan_approved: 'planning',
    final_review: 'smm_review',
    approved: 'completed',
    published: 'completed',
  })[status] || status;
const itemStatusClass = (item) =>
  item.status === 'published' || item.publishingStatus === 'published'
    ? 'published'
    : item.status === 'revision_requested'
      ? 'revision'
      : item.approvalStatus === 'pending_client_response' ||
          item.approvalStatus === 'pending'
        ? 'pending'
        : item.status === 'in_production'
          ? 'production'
          : item.status === 'approved' || item.status === 'completed'
            ? 'complete'
            : 'planned';
const eventDate = (item) => item.contentDate || item.dueDate || '';

function inRange(value, from, to) {
  if (!from && !to) return true;
  if (!value) return false;
  return (!from || value >= from) && (!to || value <= to);
}

function downloadCsv(rows) {
  const columns = [
    ['Content ID', (row) => row.id],
    ['Content Title', (row) => row.topic],
    ['Client', (row) => row.clientName],
    ['Campaign', (row) => row.campaign],
    ['Department', (row) => row.department],
    ['Assigned Employee', (row) => row.assignedTo?.name],
    ['Content Type', (row) => row.contentType],
    ['Platform', (row) => row.platform],
    ['Content Date', (row) => row.contentDate],
    ['Due Date', (row) => row.dueDate],
    ['Priority', (row) => row.priority],
    ['Production Status', (row) => productionLabel(row.status)],
    ['Approval Status', (row) => approvalLabel(row.approvalStatus)],
    ['Publishing Status', (row) => label(row.publishingStatus)],
  ];
  const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const csv = [
    columns.map(([name]) => quote(name)).join(','),
    ...rows.map((row) => columns.map(([, get]) => quote(get(row))).join(',')),
  ].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `sage-gfx-content-${today()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function MetricCard({ title, value, icon: Icon, tone, active, onClick }) {
  return (
    <button
      type="button"
      className={`master-metric-card tone-${tone}${active ? ' is-active' : ''}`}
      onClick={onClick}
      aria-pressed={active}
    >
      <span className="master-metric-icon" aria-hidden="true">
        <Icon size={19} />
      </span>
      <span className="master-metric-body">
        <strong>{value}</strong>
        <small>{title}</small>
      </span>
    </button>
  );
}

function StatusBadge({ children, kind = 'production' }) {
  return <span className={`master-status-badge ${kind}`}>{children}</span>;
}

function PlatformBadge({ item }) {
  const platform = String(item.platform || '').toLowerCase();
  const type = String(item.contentType || '').toLowerCase();
  if (platform.includes('instagram')) {
    return (
      <span className="master-platform-badge is-instagram" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
        </svg>
      </span>
    );
  }
  if (
    platform.includes('youtube') ||
    type.includes('video') ||
    type.includes('short')
  ) {
    return (
      <span className="master-platform-badge is-youtube" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
          <path d="M9.5 7.5v9l7-4.5-7-4.5z" />
        </svg>
      </span>
    );
  }
  if (platform.includes('linkedin')) {
    return (
      <span className="master-platform-badge is-linkedin" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
          <path d="M6.5 8.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM5 10h3v9H5v-9Zm5.5 0h2.8v1.3h.1c.4-.8 1.4-1.5 2.9-1.5 3.1 0 3.7 2 3.7 4.7V19h-3v-4c0-1 0-2.2-1.4-2.2s-1.6 1-1.6 2.1V19h-3v-9Z" />
        </svg>
      </span>
    );
  }
  if (platform.includes('facebook')) {
    return (
      <span className="master-platform-badge is-facebook" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
          <path d="M13.8 20v-7h2.3l.4-2.8h-2.7V8.4c0-.8.2-1.4 1.4-1.4h1.4V4.5c-.3 0-1.1-.1-2.1-.1-2.1 0-3.5 1.3-3.5 3.6v2.2H8.7V13H11v7h2.8Z" />
        </svg>
      </span>
    );
  }
  if (
    type.includes('article') ||
    type.includes('blog') ||
    String(item.department || '').toLowerCase() === 'seo'
  ) {
    return (
      <span className="master-platform-badge is-article" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6M8 13h8M8 17h5" />
        </svg>
      </span>
    );
  }
  return (
    <span className="master-platform-badge is-default" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        width="12"
        height="12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    </span>
  );
}

function weekPillTone(item) {
  const platform = String(item.platform || '').toLowerCase();
  const type = String(item.contentType || '').toLowerCase();
  const dept = String(item.department || '').toLowerCase();
  if (platform.includes('instagram') || type === 'reel' || type === 'story') return 'purple';
  if (platform.includes('youtube') || type.includes('video') || type.includes('short') || dept.includes('video')) return 'green';
  if (type.includes('article') || type.includes('blog') || dept === 'seo' || dept.includes('web') || platform.includes('linkedin') || platform.includes('facebook')) return 'blue';
  return 'amber';
}

function WeekEventPill({ item, deadlineOnly = false, onOpen }) {
  const tone = weekPillTone(item);
  const titleLabel = item.topic || [item.platform, item.contentType].filter(Boolean).join(' ') || 'Untitled content';
  const summaryTip = `${titleLabel} — ${item.clientName || 'No client'} · ${deadlineOnly ? 'Deadline · ' : ''}${productionLabel(item.status)}`;
  return (
    <button
      type="button"
      className={`master-week-pill tone-${tone}${deadlineOnly ? ' is-deadline' : ''}`}
      title={summaryTip}
      onClick={() => onOpen(item)}
    >
      <PlatformBadge item={item} />
      <span className="master-week-pill-title">{titleLabel}</span>
      <span className="master-week-pill-dots" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
          <circle cx="12" cy="5.5" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="12" cy="18.5" r="1.6" />
        </svg>
      </span>
    </button>
  );
}

function ContentEvent({
  item,
  onOpen,
  compact = false,
  draggable = false,
  onDragStart,
  deadlineOnly = false,
}) {
  const statusTone = itemStatusClass(item);
  if (compact) {
    const titleLabel =
      item.topic ||
      [item.platform, item.contentType].filter(Boolean).join(' ') ||
      'Untitled content';
    const summaryTip = `${titleLabel} — ${item.clientName || 'No client'} · ${deadlineOnly ? 'Deadline · ' : ''}${productionLabel(item.status)}`;
    return (
      <button
        type="button"
        className={`master-event-pill ${statusTone}${deadlineOnly ? ' is-deadline' : ''}`}
        title={summaryTip}
        onClick={() => onOpen(item)}
        draggable={draggable}
        onDragStart={onDragStart}
      >
        <PlatformBadge item={item} />
        <span className="master-pill-title">{titleLabel}</span>
        <span className={`master-pill-dot ${statusTone}`} aria-hidden="true" />
      </button>
    );
  }
  return (
    <button
      type="button"
      className={`master-event-card ${statusTone}`}
      onClick={() => onOpen(item)}
      draggable={draggable}
      onDragStart={onDragStart}
    >
      <span className="master-event-title-row">
        <PlatformBadge item={item} />
        <span className="master-event-title">
          {item.topic || 'Untitled content'}
        </span>
      </span>
      <span className="master-event-client">
        {item.clientName || 'No client'}
        {item.campaign ? ` · ${item.campaign}` : ''}
      </span>
      <span className="master-event-meta">
        {item.department || 'Unassigned'} ·{' '}
        {item.platform || item.contentType || 'Content'}
      </span>
      <span className="master-event-badges">
        <StatusBadge>{productionLabel(item.status)}</StatusBadge>
        {item.approvalStatus !== 'not_sent' && (
          <StatusBadge kind="approval">
            {approvalLabel(item.approvalStatus)}
          </StatusBadge>
        )}
      </span>
      <span className="master-event-footer">
        <span>{item.assignedTo?.name || 'Unassigned'}</span>
        <span>
          {item.dueDate
            ? `Due ${dateText(item.dueDate, { month: 'short', day: 'numeric' })}`
            : item.publishingTime || ''}
        </span>
      </span>
    </button>
  );
}

function CalendarDay({
  date,
  items,
  currentMonth,
  isToday,
  canCreate,
  onCreateOnDate,
  onOpen,
  onMore,
}) {
  const iso = dateKey(date);
  const visibleItems = items.slice(0, 3);
  const hiddenItemCount = items.length - visibleItems.length;
  return (
    <div
      className={`master-calendar-day${currentMonth ? '' : ' outside-month'}${isToday ? ' is-today' : ''}`}
      role="group"
      aria-label={`${dateText(iso, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}${items.length ? `, ${items.length} calendar item${items.length === 1 ? '' : 's'}` : ', no calendar items'}`}
    >
      <div className="master-calendar-day-head">
        {items.length > 0 ? (
          <button
            type="button"
            className={`master-day-num${isToday ? ' today-number' : ''}`}
            title={`View all ${items.length} item(s) on ${iso}`}
            onClick={() => onMore(iso)}
          >
            {date.getDate()}
          </button>
        ) : (
          <span className={`master-day-num${isToday ? ' today-number' : ''}`}>
            {date.getDate()}
          </span>
        )}
        <span className="master-calendar-day-right">
          {canCreate && (
            <button
              type="button"
              className="master-day-add"
              title={`Add content on ${iso}`}
              aria-label={`Add content on ${iso}`}
              onClick={() => onCreateOnDate(iso)}
            >
              <Plus size={12} />
            </button>
          )}
        </span>
      </div>
      <div className="master-calendar-day-events">
        {visibleItems.map(({ item, deadlineOnly }) => (
          <ContentEvent
            key={`${deadlineOnly ? 'due' : 'date'}-${item.id}`}
            item={item}
            compact
            deadlineOnly={deadlineOnly}
            onOpen={onOpen}
          />
        ))}
      </div>
      {hiddenItemCount > 0 && (
        <div className="master-calendar-day-foot">
          <button
            type="button"
            className="master-more-link"
            onClick={() => onMore(iso)}
          >
            +{hiddenItemCount} more
          </button>
        </div>
      )}
    </div>
  );
}

export default function MasterContentCalendar() {
  const { user, hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [options, setOptions] = useState({ clients: [], people: [] });
  const [month, setMonth] = useState(monthKey(new Date()));
  const [anchorDate, setAnchorDate] = useState(today());
  const [view, setView] = useState(() => {
    const requestedView = searchParams.get('view');
    return CALENDAR_VIEWS.includes(requestedView) ? requestedView : 'month';
  });
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState(() => ({
    ...EMPTY_FILTERS,
    status: searchParams.get('status') || '',
    client: searchParams.get('clientId') || '',
  }));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [optionsWarning, setOptionsWarning] = useState('');
  const [createDate, setCreateDate] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [viewingItem, setViewingItem] = useState(null);
  const [actionItem, setActionItem] = useState(null);
  const [moreDate, setMoreDate] = useState('');
  const [returnToDate, setReturnToDate] = useState('');
  const [draggedItemId, setDraggedItemId] = useState(null);
  const [busyItemId, setBusyItemId] = useState(null);
  const [sortConfig, setSortConfig] = useState({
    key: 'contentDate',
    direction: 'asc',
  });
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkStatus, setBulkStatus] = useState('');
  const [visibleColumns, setVisibleColumns] = useState([
    'id',
    'contentDate',
    'clientName',
    'platform',
    'topic',
    'assignedTo',
    'status',
    'approvalStatus',
  ]);
  const [sheetsCheck, setSheetsCheck] = useState({
    state: 'idle',
    message: '',
  });

  const canCreate = hasRole('admin') || user?.department?.name === 'SMM';
  const smmManagedDepartments = new Set([
    'SMM',
    'Video Editing',
    'Video & Reel Editing',
    'Videography',
  ]);
  const canEdit = (item) =>
    hasRole('admin') ||
    (hasRole('department_manager') &&
      user?.department?.name === item.department) ||
    (user?.department?.name === 'SMM' &&
      smmManagedDepartments.has(item.department));
  const openItem = (item, fromDate = '') => {
    setReturnToDate(fromDate || '');
    setActionItem(item);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setOptionsWarning('');
    try {
      const [calendarResult, optionsResult] = await Promise.allSettled([
        contentApi.list(),
        contentApi.options(),
      ]);
      if (calendarResult.status === 'rejected') throw calendarResult.reason;
      const nextItems = calendarResult.value.items || [];
      setItems(nextItems);
      if (optionsResult.status === 'fulfilled')
        setOptions({
          ...optionsResult.value,
          campaigns: [
            ...new Set(nextItems.map((item) => item.campaign).filter(Boolean)),
          ],
        });
      else
        setOptionsWarning(
          'Client and employee choices could not load. The saved content is still available.'
        );
    } catch (loadError) {
      setError(
        loadError?.response?.data?.message ||
          loadError?.message ||
          'Could not load the content calendar.'
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    setPage(0);
    setSelectedIds(new Set());
  }, [filters, month, view]);

  const isPendingItem = (item) =>
    item.status !== 'published' &&
    item.status !== 'cancelled' &&
    item.publishingStatus !== 'published' &&
    item.publishingStatus !== 'scheduled';

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        const searchText = [
          item.topic,
          item.clientName,
          item.platform,
          item.contentType,
          item.campaign,
          item.department,
          item.description,
          item.caption,
          item.hashtags,
          item.keywords,
          item.assignedTo?.name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return (
          (!filters.search ||
            searchText.includes(filters.search.trim().toLowerCase())) &&
          (!filters.client ||
            String(item.client?.id || item.clientId) === filters.client) &&
          (!filters.department || item.department === filters.department) &&
          (!filters.employee ||
            String(item.assignedTo?.id || item.assignedToId || '') ===
              filters.employee) &&
          (!filters.contentType || item.contentType === filters.contentType) &&
          (!filters.platform || item.platform === filters.platform) &&
          (!filters.campaign || item.campaign === filters.campaign) &&
          inRange(item.contentDate, filters.contentFrom, filters.contentTo) &&
          inRange(item.dueDate, filters.dueFrom, filters.dueTo) &&
          (!filters.priority || item.priority === filters.priority) &&
          (!filters.status || item.status === filters.status) &&
          (!filters.approval ||
            (filters.approval === '__pending__'
              ? PENDING_APPROVALS.includes(item.approvalStatus)
              : item.approvalStatus === filters.approval)) &&
          (!filters.publishing ||
            (filters.publishing === '__published__'
              ? item.publishingStatus === 'published' ||
                item.status === 'published' ||
                !!item.publishedDate
              : item.publishingStatus === filters.publishing)) &&
          (!filters.overdue || isOverdue(item)) &&
          (!filters.pendingOnly || isPendingItem(item))
        );
      }),
    [items, filters]
  );

  const monthDate = new Date(`${month}-01T00:00:00`);
  const monthStart = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const monthEnd = new Date(
    monthDate.getFullYear(),
    monthDate.getMonth() + 1,
    0
  );
  const firstCalendarDate = new Date(monthStart);
  firstCalendarDate.setDate(
    firstCalendarDate.getDate() - ((firstCalendarDate.getDay() + 6) % 7)
  );
  const finalCalendarDate = new Date(monthEnd);
  finalCalendarDate.setDate(
    finalCalendarDate.getDate() + (6 - ((finalCalendarDate.getDay() + 6) % 7))
  );
  if ((finalCalendarDate - firstCalendarDate) / 86400000 < 34)
    finalCalendarDate.setDate(finalCalendarDate.getDate() + 7);
  const calendarDays = [];
  for (
    const date = new Date(firstCalendarDate);
    date <= finalCalendarDate;
    date.setDate(date.getDate() + 1)
  )
    calendarDays.push(new Date(date));

  const weekStart = new Date(`${anchorDate}T00:00:00`);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart);
    date.setDate(date.getDate() + index);
    return date;
  });
  const activeDays =
    view === 'week' ? weekDays : [new Date(`${anchorDate}T00:00:00`)];
  const currentPeriodRecords =
    view === 'month'
      ? filtered.filter(
          (item) =>
            (item.contentDate || '').startsWith(month) ||
            (item.dueDate || '').startsWith(month)
        )
      : view === 'week'
        ? filtered.filter(
            (item) =>
              (eventDate(item) >= dateKey(weekDays[0]) &&
                eventDate(item) <= dateKey(weekDays[6])) ||
              (item.dueDate >= dateKey(weekDays[0]) &&
                item.dueDate <= dateKey(weekDays[6]))
          )
        : view === 'day'
          ? filtered.filter(
              (item) =>
                item.contentDate === anchorDate || item.dueDate === anchorDate
            )
          : filtered;
  const sortedRecords = [...currentPeriodRecords].sort((a, b) => {
    const get = (item) =>
      sortConfig.key === 'assignedTo'
        ? item.assignedTo?.name
        : item[sortConfig.key];
    const left = get(a) ?? '';
    const right = get(b) ?? '';
    const compare = String(left).localeCompare(String(right), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    return (
      (sortConfig.direction === 'asc' ? compare : -compare) ||
      String(a.id).localeCompare(String(b.id), undefined, { numeric: true })
    );
  });
  const pageCount = Math.max(1, Math.ceil(sortedRecords.length / pageSize));
  const pageRows = sortedRecords.slice(page * pageSize, (page + 1) * pageSize);
  const selectedRows = items.filter((item) => selectedIds.has(item.id));
  const canBulkManage = selectedRows.length > 0 && selectedRows.every(canEdit);

  const activeMetric = (key, value) => filters[key] === value;

  const setFilter = (key) => (event) =>
    setFilters((old) => ({ ...old, [key]: event.target.value }));
  const setMetricFilter = (key, value) =>
    setFilters((old) => ({
      ...EMPTY_FILTERS,
      search: old.search,
      [key]:
        old[key] === value ? (typeof value === 'boolean' ? false : '') : value,
    }));
  const clearFilters = () => setFilters(EMPTY_FILTERS);

  async function verifySheetsConnection() {
    setSheetsCheck({
      state: 'checking',
      message: 'Checking Google Sheets connection…',
    });
    try {
      const result = await contentApi.syncStatus();
      setSheetsCheck({
        state: 'connected',
        message: result?.message || 'Google Sheets connection is available.',
      });
    } catch (checkError) {
      setSheetsCheck({
        state: 'unavailable',
        message:
          checkError?.response?.data?.message ||
          'Google Sheets connection could not be verified. Content remains stored in the CRM.',
      });
    }
  }

  function shift(delta) {
    if (view === 'month') {
      const next = new Date(`${month}-01T00:00:00`);
      next.setMonth(next.getMonth() + delta);
      setMonth(monthKey(next));
      setAnchorDate(dateKey(next));
    } else {
      const next = new Date(`${anchorDate}T00:00:00`);
      next.setDate(next.getDate() + delta * (view === 'week' ? 7 : 1));
      setAnchorDate(dateKey(next));
      if (view === 'week' || view === 'day') setMonth(monthKey(next));
    }
  }

  function goToday() {
    const now = new Date();
    setMonth(monthKey(now));
    setAnchorDate(today());
  }

  async function updateProductionStatus(item, nextStatus) {
    if (!canEdit(item) || item.status === nextStatus || busyItemId) return;
    setBusyItemId(item.id);
    setError('');
    setNotice('');
    try {
      const updated = await contentApi.update(item.id, {
        productionStatus: nextStatus,
      });
      setItems((current) =>
        current.map((row) => (row.id === item.id ? updated : row))
      );
      setNotice(
        `“${item.topic || 'Content'}” moved to ${productionLabel(nextStatus)}.`
      );
    } catch (updateError) {
      setError(
        updateError?.response?.data?.message ||
          updateError?.message ||
          'Could not update the production status.'
      );
    } finally {
      setBusyItemId(null);
      setDraggedItemId(null);
    }
  }

  function toggleSelected(id) {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePageSelection(checked) {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      pageRows.forEach((item) =>
        checked ? next.add(item.id) : next.delete(item.id)
      );
      return next;
    });
  }

  async function applyBulkStatus() {
    if (!bulkStatus || !canBulkManage) return;
    setBusyItemId('bulk');
    setError('');
    setNotice('');
    try {
      const updatedRows = await Promise.all(
        selectedRows.map((item) =>
          contentApi.update(item.id, { productionStatus: bulkStatus })
        )
      );
      const byId = new Map(updatedRows.map((item) => [item.id, item]));
      setItems((current) => current.map((item) => byId.get(item.id) || item));
      setNotice(
        `Updated production status for ${updatedRows.length} content records.`
      );
      setSelectedIds(new Set());
      setBulkStatus('');
    } catch (bulkError) {
      setError(
        bulkError?.response?.data?.message ||
          bulkError?.message ||
          'Some records could not be updated. Refresh and review the selection.'
      );
      await load();
    } finally {
      setBusyItemId(null);
    }
  }

  async function deleteSelected() {
    if (
      !canBulkManage ||
      !window.confirm(
        `Delete ${selectedRows.length} selected content records? This cannot be undone.`
      )
    )
      return;
    setBusyItemId('bulk');
    setError('');
    setNotice('');
    try {
      await Promise.all(selectedRows.map((item) => contentApi.remove(item.id)));
      const removed = new Set(selectedRows.map((item) => item.id));
      setItems((current) => current.filter((item) => !removed.has(item.id)));
      setNotice(`Deleted ${removed.size} content records.`);
      setSelectedIds(new Set());
    } catch (deleteError) {
      setError(
        deleteError?.response?.data?.message ||
          deleteError?.message ||
          'Some records could not be deleted. Refresh and review the selection.'
      );
      await load();
    } finally {
      setBusyItemId(null);
    }
  }

  function renderDayEvents(date) {
    const key = dateKey(date);
    const contentItems = filtered.filter((item) => item.contentDate === key);
    const dueItems = filtered.filter(
      (item) => item.dueDate === key && item.contentDate !== key
    );
    return { contentItems, dueItems };
  }

  function titleForPeriod() {
    if (view === 'month')
      return monthDate.toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      });
    if (view === 'week')
      return `${dateText(dateKey(weekDays[0]))} – ${dateText(dateKey(weekDays[6]))}`;
    if (view === 'day')
      return new Date(`${anchorDate}T00:00:00`).toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    return 'All matching content';
  }

  const activeFilterCount = Object.entries(filters).filter(([key, value]) =>
    key === 'overdue' || key === 'pendingOnly' ? value : !!value
  ).length;
  const hasFilters = activeFilterCount > 0;
  const filterOptions = (key) =>
    [...new Set(items.map((item) => item[key]).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );

  const totalPostsCount = items.length;
  const scheduledMetricCount = items.filter(
    (item) => item.publishingStatus === 'scheduled'
  ).length;
  const publishedMetricCount = items.filter(
    (item) =>
      item.publishingStatus === 'published' ||
      item.status === 'published' ||
      !!item.publishedDate
  ).length;
  const pendingMetricCount = items.filter(isPendingItem).length;

  return (
    <main className="page master-content-page">
      <div className="page-header master-content-header">
        <div className="master-title-block">
          <span className="master-title-icon" aria-hidden="true">
            <CalendarDays size={20} />
          </span>
          <div>
            <h1>Content Calendar</h1>
            <p>Plan and manage your content schedule</p>
          </div>
        </div>
        <div className="page-header-actions">
          <details className="master-actions-menu">
            <summary
              className="btn master-export-button"
              title="Calendar actions"
              aria-label="More calendar actions"
            >
              <SlidersHorizontal size={14} /> Tools
            </summary>
            <div className="master-actions-dropdown">
              <button type="button" onClick={() => load()} disabled={loading}>
                <RefreshCw
                  size={14}
                  className={loading ? 'smm-spinning' : ''}
                />{' '}
                Refresh calendar
              </button>
              <button
                type="button"
                onClick={() => downloadCsv(sortedRecords)}
                disabled={!sortedRecords.length}
              >
                <Download size={14} /> Export CSV
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={verifySheetsConnection}
                  disabled={sheetsCheck.state === 'checking'}
                >
                  <RefreshCw
                    size={14}
                    className={
                      sheetsCheck.state === 'checking' ? 'smm-spinning' : ''
                    }
                  />
                  {sheetsCheck.state === 'connected'
                    ? 'Sheets Verified'
                    : 'Verify Sheets'}
                </button>
              )}
            </div>
          </details>
          {canCreate && (
            <button
              className="btn master-create-button"
              type="button"
              onClick={() => {
                setCreateDate(today());
                setShowCreate(true);
              }}
            >
              <Plus size={15} /> Add Content
            </button>
          )}
        </div>
      </div>

      {sheetsCheck.message && (
        <div
          className={`alert ${sheetsCheck.state === 'unavailable' ? 'alert-warning' : 'alert-success'}`}
          role="status"
        >
          {sheetsCheck.message}
        </div>
      )}
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => load()}
            disabled={loading}
          >
            Retry
          </button>
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      {optionsWarning && (
        <div className="alert alert-warning" role="status">
          {optionsWarning}
        </div>
      )}

      <section
        className="master-metrics-grid master-metrics-strip"
        aria-label="Content overview"
      >
        <MetricCard
          title="Total Posts"
          value={totalPostsCount}
          icon={ClipboardList}
          tone="blue"
          active={!hasFilters}
          onClick={clearFilters}
        />
        <MetricCard
          title="Scheduled"
          value={scheduledMetricCount}
          icon={Send}
          tone="indigo"
          active={activeMetric('publishing', 'scheduled')}
          onClick={() => setMetricFilter('publishing', 'scheduled')}
        />
        <MetricCard
          title="Published"
          value={publishedMetricCount}
          icon={CheckCircle2}
          tone="green"
          active={activeMetric('publishing', '__published__')}
          onClick={() => setMetricFilter('publishing', '__published__')}
        />
        <MetricCard
          title="Pending"
          value={pendingMetricCount}
          icon={Clock3}
          tone="amber"
          active={filters.pendingOnly}
          onClick={() => setMetricFilter('pendingOnly', true)}
        />
      </section>

      <div className="master-calendar-toolbar">
        <div className="master-period-controls">
          <div className="master-period-arrows">
            <button
              className="icon-btn"
              type="button"
              onClick={() => shift(-1)}
              aria-label="Previous period"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="icon-btn"
              type="button"
              onClick={() => shift(1)}
              aria-label="Next period"
            >
              <ChevronRight size={16} />
            </button>
          </div>
          {view === 'month' ? (
            <label className="master-month-picker" title="Select month">
              <span>{titleForPeriod()}</span>
              <svg
                viewBox="0 0 24 24"
                width="15"
                height="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
              <input
                type="month"
                aria-label="Choose month"
                value={month}
                onChange={(event) => {
                  if (!event.target.value) return;
                  setMonth(event.target.value);
                  setAnchorDate(`${event.target.value}-01`);
                }}
              />
            </label>
          ) : view === 'week' ? (
            <label className="master-week-picker" title="Select week">
              <CalendarDays size={14} aria-hidden="true" />
              <span>{titleForPeriod()}</span>
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
              <input
                type="date"
                aria-label="Choose week"
                value={anchorDate}
                onChange={(event) => {
                  if (!event.target.value) return;
                  setAnchorDate(event.target.value);
                  setMonth(event.target.value.slice(0, 7));
                }}
              />
            </label>
          ) : (
            <label className="master-week-picker" title="Select date">
              <CalendarDays size={14} aria-hidden="true" />
              <span>{titleForPeriod()}</span>
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
              <input
                type="date"
                aria-label="Choose date"
                value={anchorDate}
                onChange={(event) => {
                  if (!event.target.value) return;
                  setAnchorDate(event.target.value);
                  setMonth(event.target.value.slice(0, 7));
                }}
              />
            </label>
          )}
          {((view === 'month' && month !== monthKey(new Date()))
            || (view === 'week' && !weekDays.some((d) => dateKey(d) === today()))
            || (view === 'day' && anchorDate !== today())) && (
            <button
              className="btn btn-sm master-today-btn"
              type="button"
              onClick={goToday}
            >
              Today
            </button>
          )}
        </div>
        <div className="master-toolbar-right">
          <button
            type="button"
            className={`btn btn-sm master-filter-toggle${showFilters || hasFilters ? ' is-active' : ''}`}
            aria-expanded={showFilters}
            title="Search & filter content"
            onClick={() => setShowFilters((v) => !v)}
          >
            <Search size={13} />
            {activeFilterCount ? `Filters (${activeFilterCount})` : 'Filter'}
          </button>
          <div
            className="master-view-switch"
            role="group"
            aria-label="Calendar view"
          >
            {[
              ['month', 'Month', LayoutGrid],
              ['week', 'Week', CalendarRange],
              ['day', 'Day', CalendarDays],
            ].map(([key, text]) => (
              <button
                type="button"
                key={key}
                className={view === key ? 'active' : ''}
                onClick={() => setView(key)}
                aria-pressed={view === key}
              >
                {text}
              </button>
            ))}
          </div>
          <div
            className="master-view-switch master-view-extra"
            role="group"
            aria-label="List and board views"
          >
            {[
              ['table', 'Table', Table2],
              ['kanban', 'Board', KanbanSquare],
            ].map(([key, text, Icon]) => (
              <button
                type="button"
                key={key}
                className={view === key ? 'active' : ''}
                onClick={() => setView(key)}
                aria-pressed={view === key}
                title={text}
              >
                <Icon size={14} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {showFilters && (
        <section
          className="card master-filter-panel"
          aria-label="Content filters"
        >
          <div className="master-filter-heading">
            <div>
              <h2>
                <ListFilter size={16} /> Advanced Filters
              </h2>
              <span className="muted">{filtered.length} matching records</span>
            </div>
            <button
              type="button"
              className="btn btn-sm master-clear-filters"
              onClick={clearFilters}
              disabled={!hasFilters}
            >
              <X size={14} /> Clear all
            </button>
          </div>
          <div className="master-filter-grid">
            <label className="master-search-filter">
              <span>Search</span>
              <span className="master-search-input">
                <Search size={15} />
                <input
                  className="input"
                  type="search"
                  value={filters.search}
                  onChange={setFilter('search')}
                  placeholder="Title, client, campaign, platform"
                />
              </span>
            </label>
            <label>
              <span>Client</span>
              <select
                className="select"
                value={filters.client}
                onChange={setFilter('client')}
              >
                <option value="">All clients</option>
                {options.clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Department</span>
              <select
                className="select"
                value={filters.department}
                onChange={setFilter('department')}
              >
                <option value="">All departments</option>
                {CONTENT_CALENDAR_DEPARTMENTS.map((department) => (
                  <option key={department}>{department}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Employee</span>
              <select
                className="select"
                value={filters.employee}
                onChange={setFilter('employee')}
              >
                <option value="">All employees</option>
                {options.people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Content type</span>
              <select
                className="select"
                value={filters.contentType}
                onChange={setFilter('contentType')}
              >
                <option value="">All types</option>
                {filterOptions('contentType').map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Platform</span>
              <select
                className="select"
                value={filters.platform}
                onChange={setFilter('platform')}
              >
                <option value="">All platforms</option>
                {filterOptions('platform').map((platform) => (
                  <option key={platform}>{platform}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Campaign</span>
              <select
                className="select"
                value={filters.campaign}
                onChange={setFilter('campaign')}
              >
                <option value="">All campaigns</option>
                {filterOptions('campaign').map((campaign) => (
                  <option key={campaign}>{campaign}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Production status</span>
              <select
                className="select"
                value={filters.status}
                onChange={setFilter('status')}
              >
                <option value="">All production statuses</option>
                {PRODUCTION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {productionLabel(status)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Approval status</span>
              <select
                className="select"
                value={filters.approval}
                onChange={setFilter('approval')}
              >
                <option value="">All approval statuses</option>
                <option value="__pending__">Pending approval</option>
                {APPROVAL_STATUSES.filter((status) => status !== 'pending').map(
                  (status) => (
                    <option key={status} value={status}>
                      {approvalLabel(status)}
                    </option>
                  )
                )}
              </select>
            </label>
            <label>
              <span>Publishing status</span>
              <select
                className="select"
                value={filters.publishing}
                onChange={setFilter('publishing')}
              >
                <option value="">All publishing statuses</option>
                <option value="__published__">Published</option>
                {PUBLISHING_STATUSES.filter(
                  (status) => status !== 'published'
                ).map((status) => (
                  <option key={status} value={status}>
                    {label(status)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Priority</span>
              <select
                className="select"
                value={filters.priority}
                onChange={setFilter('priority')}
              >
                <option value="">All priorities</option>
                {['low', 'medium', 'high', 'urgent'].map((priority) => (
                  <option key={priority} value={priority}>
                    {label(priority)}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="master-date-range">
              <legend>Content date range</legend>
              <input
                className="input"
                type="date"
                aria-label="Content date from"
                value={filters.contentFrom}
                onChange={setFilter('contentFrom')}
              />
              <span>to</span>
              <input
                className="input"
                type="date"
                aria-label="Content date to"
                value={filters.contentTo}
                onChange={setFilter('contentTo')}
              />
            </fieldset>
            <fieldset className="master-date-range">
              <legend>Due date range</legend>
              <input
                className="input"
                type="date"
                aria-label="Due date from"
                value={filters.dueFrom}
                onChange={setFilter('dueFrom')}
              />
              <span>to</span>
              <input
                className="input"
                type="date"
                aria-label="Due date to"
                value={filters.dueTo}
                onChange={setFilter('dueTo')}
              />
            </fieldset>
          </div>
        </section>
      )}

      {(hasFilters || (!loading && !currentPeriodRecords.length)) && (
        <div className="master-results-line" aria-live="polite">
          <span>
            {currentPeriodRecords.length === 0 && !loading
              ? error && !items.length
                ? 'Calendar content is unavailable until the data can be loaded.'
                : `${hasFilters ? 'No matching content' : 'No content scheduled'} in ${view === 'table' || view === 'kanban' ? 'this view' : titleForPeriod()}.`
              : `${currentPeriodRecords.length} matching item${currentPeriodRecords.length === 1 ? '' : 's'}`}
          </span>
          <div className="master-results-links">
            {hasFilters && (
              <button
                type="button"
                className="link-button"
                onClick={clearFilters}
              >
                Reset filters
              </button>
            )}
            {!loading &&
              !error &&
              !currentPeriodRecords.length &&
              canCreate && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    setCreateDate(today());
                    setShowCreate(true);
                  }}
                >
                  <Plus size={14} /> Add content
                </button>
              )}
          </div>
        </div>
      )}

      {loading && !items.length && (
        <Loading block label="Loading content calendar…" />
      )}

      {!loading && view === 'month' && (
        <section className="master-month-grid" aria-label={titleForPeriod()}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
            <div className="master-day-heading" key={day}>
              {day}
            </div>
          ))}
          {calendarDays.map((date) => {
            const key = dateKey(date);
            const dayItems = [
              ...filtered
                .filter((item) => item.contentDate === key)
                .map((item) => ({ item, deadlineOnly: false })),
              ...filtered
                .filter(
                  (item) => item.dueDate === key && item.contentDate !== key
                )
                .map((item) => ({ item, deadlineOnly: true })),
            ];
            return (
              <CalendarDay
                key={key}
                date={date}
                items={dayItems}
                currentMonth={date.getMonth() === monthDate.getMonth()}
                isToday={key === today()}
                canCreate={canCreate}
                onCreateOnDate={(iso) => {
                  setCreateDate(iso);
                  setShowCreate(true);
                }}
                onOpen={openItem}
                onMore={setMoreDate}
              />
            );
          })}
        </section>
      )}

      {!loading && view === 'week' && (
        <section className="master-week-grid" aria-label={titleForPeriod()}>
          {weekDays.map((date) => {
            const key = dateKey(date);
            const isTodayCell = key === today();
            const { contentItems, dueItems } = renderDayEvents(date);
            const dayAllItems = [
              ...contentItems.map((item) => ({ item, deadlineOnly: false })),
              ...dueItems.map((item) => ({ item, deadlineOnly: true })),
            ];
            return (
              <div
                className={`master-week-col${isTodayCell ? ' is-today' : ''}`}
                key={key}
              >
                <header className="master-week-col-head">
                  <span className="master-week-col-weekday">
                    {date.toLocaleDateString(undefined, { weekday: 'short' })}
                  </span>
                  {dayAllItems.length > 0 ? (
                    <button
                      type="button"
                      className="master-week-col-day"
                      title={`View all ${dayAllItems.length} item(s) on ${key}`}
                      onClick={() => setMoreDate(key)}
                    >
                      {date.getDate()}
                    </button>
                  ) : (
                    <span className="master-week-col-day">{date.getDate()}</span>
                  )}
                  {canCreate && (
                    <button
                      type="button"
                      className="master-day-add master-week-add"
                      title={`Add content on ${key}`}
                      aria-label={`Add content on ${key}`}
                      onClick={() => {
                        setCreateDate(key);
                        setShowCreate(true);
                      }}
                    >
                      <Plus size={12} />
                    </button>
                  )}
                </header>
                <div className="master-week-col-body">
                  {dayAllItems.map(({ item, deadlineOnly }) => (
                    <WeekEventPill
                      key={`${deadlineOnly ? 'due' : 'date'}-${item.id}`}
                      item={item}
                      deadlineOnly={deadlineOnly}
                      onOpen={openItem}
                    />
                  ))}
                  {dayAllItems.length > 1 && (
                    <div className="master-calendar-day-foot">
                      <button
                        type="button"
                        className="master-more-link"
                        onClick={() => setMoreDate(key)}
                      >
                        View all ({dayAllItems.length})
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {!loading && view === 'day' && (() => {
        const dayDate = activeDays[0];
        const key = dateKey(dayDate);
        const isTodayCell = key === today();
        const { contentItems, dueItems } = renderDayEvents(dayDate);
        const dayRows = [
          ...contentItems.map((item) => ({ item, deadlineOnly: false })),
          ...dueItems.map((item) => ({ item, deadlineOnly: true })),
        ].sort((a, b) => (a.item.publishingTime || '99:99').localeCompare(b.item.publishingTime || '99:99'));

        return (
          <section
            className={`master-day-board${isTodayCell ? ' is-today' : ''}`}
            aria-label={titleForPeriod()}
          >
            <header className="master-day-board-head">
              <div className="master-day-board-title">
                <span className="master-day-badge">
                  <small>{dayDate.toLocaleDateString(undefined, { weekday: 'short' })}</small>
                  <strong>{dayDate.getDate()}</strong>
                </span>
                <div>
                  <h2>
                    {dayDate.toLocaleDateString(undefined, {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                    {isTodayCell && <span className="master-day-today-tag">Today</span>}
                  </h2>
                  <p>
                    {dayRows.length
                      ? `${contentItems.length} scheduled${dueItems.length ? ` · ${dueItems.length} due` : ''}`
                      : 'Nothing scheduled yet'}
                  </p>
                </div>
              </div>
              {canCreate && (
                <button
                  type="button"
                  className="btn btn-sm master-create-button"
                  onClick={() => {
                    setCreateDate(key);
                    setShowCreate(true);
                  }}
                >
                  <Plus size={14} /> Add Content
                </button>
              )}
            </header>

            <div className="master-day-board-body">
              {dayRows.length > 0 ? (
                dayRows.map(({ item, deadlineOnly }) => {
                  const tone = weekPillTone(item);
                  const titleLabel = item.topic || [item.platform, item.contentType].filter(Boolean).join(' ') || 'Untitled content';
                  return (
                    <div
                      key={`${deadlineOnly ? 'due' : 'date'}-${item.id}`}
                      className="master-day-row"
                    >
                      <div className="master-day-time-col">
                        {deadlineOnly ? (
                          <span className="master-day-slot is-deadline">Due</span>
                        ) : (
                          <span className="master-day-slot">
                            {item.publishingTime || 'All day'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className={`master-day-card tone-${tone}${deadlineOnly ? ' is-deadline' : ''}`}
                        onClick={() => openItem(item)}
                      >
                        <div className="master-day-card-top">
                          <div className="master-day-card-heading">
                            <PlatformBadge item={item} />
                            <strong>{titleLabel}</strong>
                          </div>
                          <div className="master-day-card-badges">
                            <StatusBadge>{productionLabel(item.status)}</StatusBadge>
                            {item.approvalStatus && item.approvalStatus !== 'not_sent' && (
                              <StatusBadge kind="approval">
                                {approvalLabel(item.approvalStatus)}
                              </StatusBadge>
                            )}
                            {item.publishingStatus && item.publishingStatus !== 'not_scheduled' && (
                              <StatusBadge kind="publishing">
                                {label(item.publishingStatus)}
                              </StatusBadge>
                            )}
                            <span className="master-week-pill-dots" aria-hidden="true">
                              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                                <circle cx="12" cy="5.5" r="1.6" />
                                <circle cx="12" cy="12" r="1.6" />
                                <circle cx="12" cy="18.5" r="1.6" />
                              </svg>
                            </span>
                          </div>
                        </div>
                        <div className="master-day-card-meta">
                          <span>{item.clientName || 'No client'}</span>
                          <span>{item.department || 'Unassigned'}</span>
                          <span>{[item.platform, item.contentType].filter(Boolean).join(' · ') || 'Content'}</span>
                          {item.campaign && <span>{item.campaign}</span>}
                          <span>{item.assignedTo?.name || 'Unassigned'}</span>
                          {item.dueDate && <span>Due {dateText(item.dueDate, { month: 'short', day: 'numeric' })}</span>}
                        </div>
                        {item.caption && (
                          <p className="master-day-card-caption">{item.caption}</p>
                        )}
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="master-day-empty">
                  <CalendarDays size={26} aria-hidden="true" />
                  <strong>No content scheduled for this day</strong>
                  <span>Click Add Content to schedule a post, reel, or brief for {dateText(key)}.</span>
                  {canCreate && (
                    <button
                      type="button"
                      className="btn btn-sm master-create-button"
                      onClick={() => {
                        setCreateDate(key);
                        setShowCreate(true);
                      }}
                    >
                      <Plus size={14} /> Add Content
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        );
      })()}

      {!loading && view === 'table' && (
        <section className="card master-table-panel">
          <div className="master-table-toolbar">
            <div className="master-bulk-actions">
              <span>
                {selectedIds.size
                  ? `${selectedIds.size} selected`
                  : `${sortedRecords.length} records`}
              </span>
              {canBulkManage && (
                <>
                  <select
                    className="select"
                    value={bulkStatus}
                    onChange={(event) => setBulkStatus(event.target.value)}
                    aria-label="Bulk production status"
                  >
                    <option value="">Set production status…</option>
                    {KANBAN_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {productionLabel(status)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={applyBulkStatus}
                    disabled={!bulkStatus || !!busyItemId}
                  >
                    Apply status
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={deleteSelected}
                    disabled={!!busyItemId}
                  >
                    Delete selected
                  </button>
                </>
              )}
            </div>
            <details className="master-column-menu">
              <summary>Columns</summary>
              <div>
                {TABLE_COLUMNS.map(([key, name]) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={visibleColumns.includes(key)}
                      onChange={() =>
                        setVisibleColumns((current) =>
                          current.includes(key)
                            ? current.filter((column) => column !== key)
                            : [...current, key]
                        )
                      }
                    />
                    {name}
                  </label>
                ))}
              </div>
            </details>
          </div>
          <div className="table-wrap">
            <table className="data-table master-content-table">
              <thead>
                <tr>
                  <th className="master-select-cell">
                    <input
                      type="checkbox"
                      aria-label="Select records on this page"
                      checked={
                        pageRows.length > 0 &&
                        pageRows.every((item) => selectedIds.has(item.id))
                      }
                      onChange={(event) =>
                        togglePageSelection(event.target.checked)
                      }
                    />
                  </th>
                  {TABLE_COLUMNS.filter(([key]) =>
                    visibleColumns.includes(key)
                  ).map(([key, heading]) => (
                    <th
                      key={key}
                      aria-sort={
                        sortConfig.key === key
                          ? sortConfig.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                    >
                      <button
                        type="button"
                        className="master-sort-button"
                        onClick={() =>
                          setSortConfig((current) => ({
                            key,
                            direction:
                              current.key === key && current.direction === 'asc'
                                ? 'desc'
                                : 'asc',
                          }))
                        }
                      >
                        {heading}
                        {sortConfig.key === key && (
                          <span>
                            {sortConfig.direction === 'asc' ? ' ↑' : ' ↓'}
                          </span>
                        )}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((item) => (
                  <tr key={item.id}>
                    <td className="master-select-cell">
                      <input
                        type="checkbox"
                        aria-label={`Select ${item.topic || `content ${item.id}`}`}
                        checked={selectedIds.has(item.id)}
                        onChange={() => toggleSelected(item.id)}
                      />
                    </td>
                    {TABLE_COLUMNS.filter(([key]) =>
                      visibleColumns.includes(key)
                    ).map(([key]) => (
                      <td key={key}>
                        {key === 'topic' ? (
                          <button
                            type="button"
                            className="link-button"
                            onClick={() => openItem(item)}
                          >
                            {item.topic || 'Untitled'}
                          </button>
                        ) : key === 'assignedTo' ? (
                          item.assignedTo?.name || 'Unassigned'
                        ) : key === 'status' ? (
                          <StatusBadge>
                            {productionLabel(item.status)}
                          </StatusBadge>
                        ) : key === 'approvalStatus' ? (
                          <StatusBadge kind="approval">
                            {approvalLabel(item.approvalStatus)}
                          </StatusBadge>
                        ) : key === 'publishingStatus' ? (
                          <StatusBadge kind="publishing">
                            {label(item.publishingStatus)}
                          </StatusBadge>
                        ) : key === 'contentDate' || key === 'dueDate' ? (
                          <span
                            className={
                              key === 'dueDate' && isOverdue(item)
                                ? 'overdue-text'
                                : ''
                            }
                          >
                            {item[key]
                              ? String(item[key]).slice(0, 10)
                              : 'No date'}
                          </span>
                        ) : key === 'priority' ? (
                          label(item.priority) || '—'
                        ) : (
                          item[key] || '—'
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
                {!pageRows.length && (
                  <tr>
                    <td
                      colSpan={visibleColumns.length + 1}
                      className="muted master-table-empty"
                    >
                      No content matches these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="master-table-pagination">
            <span>
              Showing {sortedRecords.length ? page * pageSize + 1 : 0}–
              {Math.min((page + 1) * pageSize, sortedRecords.length)} of{' '}
              {sortedRecords.length}
            </span>
            <label>
              Rows
              <select
                className="select"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(0);
                }}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </label>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPage((current) => Math.max(0, current - 1))}
              disabled={page === 0}
            >
              Previous
            </button>
            <span>
              Page {page + 1} of {pageCount}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                setPage((current) => Math.min(pageCount - 1, current + 1))
              }
              disabled={page >= pageCount - 1}
            >
              Next
            </button>
          </div>
          <nav
            className="content-client-tabs"
            aria-label="Filter content by client"
          >
            <button
              type="button"
              className={!filters.client ? 'active' : ''}
              onClick={() =>
                setFilters((current) => ({ ...current, client: '' }))
              }
            >
              All Clients ({items.length})
            </button>
            {options.clients.map((client) => {
              const count = items.filter(
                (item) =>
                  String(item.client?.id || item.clientId) === String(client.id)
              ).length;
              return (
                <button
                  type="button"
                  key={client.id}
                  className={
                    filters.client === String(client.id) ? 'active' : ''
                  }
                  onClick={() =>
                    setFilters((current) => ({
                      ...current,
                      client:
                        filters.client === String(client.id)
                          ? ''
                          : String(client.id),
                    }))
                  }
                >
                  {client.name} ({count})
                </button>
              );
            })}
          </nav>
        </section>
      )}

      {!loading && view === 'kanban' && (
        <section
          className="master-kanban-board"
          aria-label="Production status kanban board"
        >
          {KANBAN_STATUSES.map((status) => {
            const columnItems = currentPeriodRecords.filter(
              (item) => productionGroup(item.status) === status
            );
            return (
              <div
                key={status}
                className={`master-kanban-column${draggedItemId ? ' can-drop' : ''}`}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const id =
                    event.dataTransfer.getData('text/plain') || draggedItemId;
                  const item = currentPeriodRecords.find(
                    (candidate) => String(candidate.id) === String(id)
                  );
                  if (item) updateProductionStatus(item, status);
                }}
              >
                <header>
                  <h2>{productionLabel(status)}</h2>
                  <span>{columnItems.length}</span>
                </header>
                {columnItems.map((item) => (
                  <ContentEvent
                    key={item.id}
                    item={item}
                    onOpen={openItem}
                    draggable={canEdit(item)}
                    onDragStart={(event) => {
                      setDraggedItemId(item.id);
                      event.dataTransfer.setData('text/plain', String(item.id));
                      event.dataTransfer.effectAllowed = 'move';
                    }}
                  />
                ))}
                {!columnItems.length && (
                  <p className="master-kanban-empty">Drop content here</p>
                )}
              </div>
            );
          })}
        </section>
      )}

      <div className="master-subnav-bar master-subnav-footer">
        <ContentCalendarSubnav />
        <span
          className={`master-sync-pill state-${sheetsCheck.state}`}
          title={
            sheetsCheck.message || 'Calendar records stored in CRM database'
          }
        >
          {sheetsCheck.state === 'connected'
            ? 'Sheets Connected'
            : `${items.length} CRM Records`}
        </span>
      </div>

      {busyItemId && (
        <div className="master-save-indicator" role="status">
          Saving production status…
        </div>
      )}
      {(showCreate || editingItem) && (
        <ContentForm
          item={editingItem || undefined}
          options={options}
          defaultDate={createDate || today()}
          onClose={() => {
            const backDate = returnToDate;
            setShowCreate(false);
            setEditingItem(null);
            setReturnToDate('');
            if (backDate && editingItem) setMoreDate(backDate);
          }}
          onSaved={async (_saved, message) => {
            setShowCreate(false);
            setEditingItem(null);
            setReturnToDate('');
            setNotice(message || 'Content saved.');
            await load();
          }}
        />
      )}
      {actionItem && (
        <Modal
          title={actionItem.topic || 'Content options'}
          onClose={() => {
            const backDate = returnToDate;
            setActionItem(null);
            setReturnToDate('');
            if (backDate) setMoreDate(backDate);
          }}
          width="500px"
          footer={
            <>
              {returnToDate && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const backDate = returnToDate;
                    setActionItem(null);
                    setReturnToDate('');
                    setMoreDate(backDate);
                  }}
                >
                  Back to{' '}
                  {dateText(returnToDate, { month: 'short', day: 'numeric' })}
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setActionItem(null);
                  setReturnToDate('');
                }}
              >
                Cancel
              </button>
            </>
          }
        >
          <div className="master-choice-modal">
            <div className="master-choice-summary">
              <div className="master-choice-meta">
                <strong>{actionItem.clientName || 'No client'}</strong>
                {actionItem.campaign && <span>{actionItem.campaign}</span>}
                <span>{actionItem.department || 'Unassigned'}</span>
                <span>
                  {[actionItem.platform, actionItem.contentType]
                    .filter(Boolean)
                    .join(' · ') || 'Content'}
                </span>
                <span>{dateText(actionItem.contentDate)}</span>
              </div>
              <div className="master-choice-badges">
                <StatusBadge>{productionLabel(actionItem.status)}</StatusBadge>
                {actionItem.approvalStatus &&
                  actionItem.approvalStatus !== 'not_sent' && (
                    <StatusBadge kind="approval">
                      {approvalLabel(actionItem.approvalStatus)}
                    </StatusBadge>
                  )}
                {actionItem.publishingStatus &&
                  actionItem.publishingStatus !== 'not_scheduled' && (
                    <StatusBadge kind="publishing">
                      {label(actionItem.publishingStatus)}
                    </StatusBadge>
                  )}
              </div>
            </div>

            <p className="master-choice-prompt">
              What would you like to do with this content?
            </p>

            <div className="master-choice-actions">
              <button
                type="button"
                className="master-choice-card"
                onClick={() => {
                  const chosen = actionItem;
                  setActionItem(null);
                  setViewingItem(chosen);
                }}
              >
                <span className="master-choice-icon">
                  <Eye size={20} />
                </span>
                <span className="master-choice-copy">
                  <strong>Show</strong>
                  <small>
                    View full brief, caption, team, schedule, and links
                  </small>
                </span>
              </button>

              <button
                type="button"
                className={`master-choice-card is-primary${!canEdit(actionItem) ? ' is-disabled' : ''}`}
                disabled={!canEdit(actionItem)}
                title={
                  !canEdit(actionItem)
                    ? 'View-only access for this department'
                    : 'Edit this content record'
                }
                onClick={() => {
                  const chosen = actionItem;
                  setActionItem(null);
                  setEditingItem(chosen);
                }}
              >
                <span className="master-choice-icon">
                  {canEdit(actionItem) ? (
                    <Pencil size={20} />
                  ) : (
                    <Lock size={20} />
                  )}
                </span>
                <span className="master-choice-copy">
                  <strong>Edit</strong>
                  <small>
                    {canEdit(actionItem)
                      ? 'Update schedule, team, copy, creative links, and status'
                      : 'View-only access for your role or department'}
                  </small>
                </span>
              </button>
            </div>
          </div>
        </Modal>
      )}
      {viewingItem && (
        <Modal
          title={viewingItem.topic || 'Content details'}
          onClose={() => {
            const backDate = returnToDate;
            setViewingItem(null);
            setReturnToDate('');
            if (backDate) setMoreDate(backDate);
          }}
          width="780px"
          footer={
            <>
              {returnToDate && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const backDate = returnToDate;
                    setViewingItem(null);
                    setReturnToDate('');
                    setMoreDate(backDate);
                  }}
                >
                  Back to{' '}
                  {dateText(returnToDate, { month: 'short', day: 'numeric' })}
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setViewingItem(null);
                  setReturnToDate('');
                }}
              >
                Close
              </button>
              {canEdit(viewingItem) && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const target = viewingItem;
                    setViewingItem(null);
                    setEditingItem(target);
                  }}
                >
                  <Pencil size={15} /> Edit Content
                </button>
              )}
            </>
          }
        >
          <div className="content-detail-sections">
            <div className="content-detail-badges">
              <StatusBadge>{productionLabel(viewingItem.status)}</StatusBadge>
              <StatusBadge kind="approval">
                {approvalLabel(viewingItem.approvalStatus)}
              </StatusBadge>
              <StatusBadge kind="publishing">
                {label(viewingItem.publishingStatus) || 'Not scheduled'}
              </StatusBadge>
              {viewingItem.priority && (
                <span className="master-detail-chip">
                  Priority: {label(viewingItem.priority)}
                </span>
              )}
            </div>

            <section className="content-detail-section">
              <h3>Overview &amp; Schedule</h3>
              <dl className="content-detail-list">
                {[
                  ['Client', viewingItem.clientName],
                  ['Campaign', viewingItem.campaign],
                  ['Department', viewingItem.department],
                  [
                    'Platform & Format',
                    [viewingItem.platform, viewingItem.contentType]
                      .filter(Boolean)
                      .join(' · '),
                  ],
                  ['Content date', dateText(viewingItem.contentDate)],
                  ['Start date', dateText(viewingItem.startDate)],
                  ['Due date', dateText(viewingItem.dueDate)],
                  ['Approval deadline', dateText(viewingItem.approvalDeadline)],
                  [
                    'Publishing date/time',
                    `${dateText(viewingItem.publishedDate || viewingItem.contentDate)}${viewingItem.publishingTime ? ` · ${viewingItem.publishingTime}` : ''}`,
                  ],
                ].map(([name, value]) => (
                  <div key={name} className="content-detail-item">
                    <dt>{name}</dt>
                    <dd>{value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="content-detail-section">
              <h3>Team &amp; Feedback</h3>
              <dl className="content-detail-list">
                {[
                  ['Assigned employee', viewingItem.assignedTo?.name],
                  ['Designer / Editor', viewingItem.designer?.name],
                  ['Internal reviewer', viewingItem.internalReviewer?.name],
                  [
                    'Revisions',
                    viewingItem.revisionCount
                      ? `${viewingItem.revisionCount} revision(s)`
                      : '0',
                  ],
                ].map(([name, value]) => (
                  <div key={name} className="content-detail-item">
                    <dt>{name}</dt>
                    <dd>{value || '—'}</dd>
                  </div>
                ))}
                {viewingItem.feedback && (
                  <div className="content-detail-item content-detail-wide">
                    <dt>Client feedback</dt>
                    <dd>{viewingItem.feedback}</dd>
                  </div>
                )}
              </dl>
            </section>

            <section className="content-detail-section">
              <h3>Copy &amp; Production Brief</h3>
              <dl className="content-detail-list">
                {[
                  ['Description', viewingItem.description, true],
                  [
                    'Production instructions',
                    viewingItem.productionInstructions,
                    true,
                  ],
                  ['Caption', viewingItem.caption, true],
                  ['Hashtags', viewingItem.hashtags, false],
                  ['Keywords', viewingItem.keywords, false],
                  ['Call to action', viewingItem.callToAction, false],
                  ['Internal notes', viewingItem.notes, true],
                ].map(([name, value, wide]) => (
                  <div
                    key={name}
                    className={`content-detail-item${wide ? ' content-detail-wide' : ''}`}
                  >
                    <dt>{name}</dt>
                    <dd>{value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="content-detail-section">
              <h3>Creative &amp; Published Links</h3>
              <dl className="content-detail-list">
                {[
                  ['Reference / asset', viewingItem.assetLink],
                  ['Draft creative', viewingItem.draftLink],
                  ['Final creative', viewingItem.finalDeliveryLink],
                  ['Published URL', viewingItem.publishedUrl],
                ].map(([name, url]) => (
                  <div key={name} className="content-detail-item">
                    <dt>{name}</dt>
                    <dd>
                      {safeHttpUrl(url) ? (
                        <a
                          className="content-detail-link"
                          href={safeHttpUrl(url)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink size={13} /> Open link
                        </a>
                      ) : (
                        url || '—'
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </Modal>
      )}
      {moreDate && (
        <Modal
          title={`All Content · ${dateText(moreDate)}`}
          onClose={() => setMoreDate('')}
          width="600px"
          footer={
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setMoreDate('')}
              >
                Close
              </button>
              {canCreate && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const targetDate = moreDate;
                    setMoreDate('');
                    setCreateDate(targetDate);
                    setShowCreate(true);
                  }}
                >
                  <Plus size={15} /> Add content
                </button>
              )}
            </>
          }
        >
          <div className="master-more-list">
            {filtered
              .filter(
                (item) =>
                  item.contentDate === moreDate || item.dueDate === moreDate
              )
              .map((item) => (
                <ContentEvent
                  key={`${item.contentDate === moreDate ? 'date' : 'due'}-${item.id}`}
                  item={item}
                  deadlineOnly={item.contentDate !== moreDate}
                  onOpen={(record) => {
                    const activeDate = moreDate;
                    setMoreDate('');
                    openItem(record, activeDate);
                  }}
                />
              ))}
          </div>
        </Modal>
      )}
    </main>
  );
}
