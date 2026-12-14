import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';

import api, { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import {
  CLIENT_STATUS,
  PROJECT_STATUS,
  TASK_STATUS,
  CONTENT_STAGE,
  COMM_TYPE_PILL,
} from '../constants/labels';
import { formatDate } from '../utils/format';
import Pill from './Pill';

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;

/**
 * Header search across clients, projects, tasks, employees (admin), content and
 * communications. Results are scoped by the API exactly like each module's list.
 *
 * Content results have no id: they open the calendar by month and topic, so the
 * hidden sheet ID is never put in a URL.
 */
export default function GlobalSearch() {
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');

  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [active, setActive] = useState(0);
  const requestId = useRef(0);
  const inputRef = useRef(null);
  const boxRef = useRef(null);

  const term = q.trim();

  useEffect(() => {
    if (term.length < MIN_CHARS) {
      requestId.current++;
      setData(null);
      setLoading(false);
      setError(null);
      return undefined;
    }
    const id = ++requestId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get('/search', { params: { q: term } });
        if (id === requestId.current) {
          setData(res.data.data);
          setError(null);
          setActive(0);
        }
      } catch (err) {
        if (id === requestId.current) {
          setData(null);
          setError(apiErrorMessage(err, 'Search failed'));
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [term]);

  // Ctrl/Cmd+K focuses search from anywhere; clicking outside closes it.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    const onClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, []);

  const sections = useMemo(() => {
    const g = data?.groups;
    if (!g) return [];
    const enc = encodeURIComponent(term);
    const out = [
      g.clients && {
        title: 'Clients',
        more: `/clients?search=${enc}`,
        group: g.clients,
        rows: g.clients.items.map((c) => ({
          key: `c${c.id}`,
          to: `/clients/${c.id}`,
          primary: c.name,
          secondary: [c.clientCode, c.contactPerson]
            .filter(Boolean)
            .join(' · '),
          pill: <Pill map={CLIENT_STATUS} value={c.status} />,
        })),
      },
      g.projects && {
        title: 'Projects',
        more: `/projects?search=${enc}`,
        group: g.projects,
        rows: g.projects.items.map((p) => ({
          key: `p${p.id}`,
          to: `/projects/${p.id}`,
          primary: p.name,
          secondary: [p.projectCode, p.client?.name]
            .filter(Boolean)
            .join(' · '),
          pill: <Pill map={PROJECT_STATUS} value={p.status} />,
        })),
      },
      g.tasks && {
        title: 'Tasks',
        more: `/tasks?search=${enc}`,
        group: g.tasks,
        rows: g.tasks.items.map((t) => ({
          key: `t${t.id}`,
          to: `/tasks/${t.id}`,
          primary: t.title,
          secondary: [
            t.taskCode,
            t.assignee?.name,
            t.dueDate && `Due ${formatDate(t.dueDate)}`,
          ]
            .filter(Boolean)
            .join(' · '),
          pill: <Pill map={TASK_STATUS} value={t.status} />,
        })),
      },
      isAdmin &&
        g.employees && {
          title: 'Employees',
          more: `/employees?search=${enc}`,
          group: g.employees,
          rows: g.employees.items.map((u) => ({
            key: `u${u.id}`,
            to: `/employees?search=${encodeURIComponent(u.employeeCode || u.name)}`,
            primary: u.name,
            secondary: [
              u.employeeCode,
              u.designation,
              u.department?.name,
              u.status !== 'active' && 'inactive',
            ]
              .filter(Boolean)
              .join(' · '),
          })),
        },
      g.content && {
        title: 'Content',
        group: g.content,
        more: `/content?search=${enc}`,
        rows: g.content.items.map((c, i) => ({
          key: `k${i}`,
          to: `/content?${new URLSearchParams({ ...(c.contentDate ? { month: c.contentDate.slice(0, 7) } : {}), search: c.topic || term })}`,
          primary: c.topic || 'Untitled',
          secondary: [
            c.client?.name,
            c.platform,
            c.contentDate && formatDate(c.contentDate),
          ]
            .filter(Boolean)
            .join(' · '),
          pill: <Pill map={CONTENT_STAGE} value={c.status} />,
        })),
      },
      g.communications && {
        title: 'Communications',
        more: `/communications?search=${enc}`,
        group: g.communications,
        rows: g.communications.items.map((c) => ({
          key: `m${c.id}`,
          to: `/communications?search=${enc}&clientId=${c.client.id}`,
          primary: c.message || '(notes only)',
          secondary: [c.client?.name, formatDate(c.commDate)]
            .filter(Boolean)
            .join(' · '),
          pill: <Pill map={COMM_TYPE_PILL} value={c.commType} />,
        })),
      },
    ].filter(Boolean);
    return out.filter((s) => s.rows.length);
  }, [data, term, isAdmin]);

  const flat = sections.flatMap((s) => s.rows);

  function go(to) {
    setOpen(false);
    setQ('');
    navigate(to);
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!flat.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => (a + 1) % flat.length);
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => (a - 1 + flat.length) % flat.length);
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      go(flat[active].to);
    }
  }

  const showPanel = open && term.length > 0;
  let index = -1;

  return (
    <div className="global-search" ref={boxRef}>
      <div className="search-input">
        <Search size={15} aria-hidden="true" />
        <input
          ref={inputRef}
          className="input"
          placeholder="Search…  Ctrl+K"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          aria-label="Search everything"
          aria-expanded={showPanel}
          aria-controls="global-search-results"
          role="combobox"
          maxLength={100}
        />
        {q && (
          <button
            type="button"
            className="global-search-clear"
            onClick={() => {
              setQ('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {showPanel && (
        <div
          className="global-search-panel"
          id="global-search-results"
          role="listbox"
        >
          {term.length < MIN_CHARS && (
            <div className="global-search-note">
              Type at least {MIN_CHARS} characters.
            </div>
          )}
          {term.length >= MIN_CHARS && loading && !data && (
            <div className="global-search-note">Searching…</div>
          )}
          {error && (
            <div
              className="global-search-note"
              style={{ color: 'var(--color-danger)' }}
            >
              {error}
            </div>
          )}
          {term.length >= MIN_CHARS &&
            data &&
            !loading &&
            sections.length === 0 && (
              <div className="global-search-note">No results for “{term}”.</div>
            )}
          {sections.map((s) => (
            <div key={s.title} className="global-search-section">
              <div className="global-search-head">
                <span>{s.title}</span>
                {s.group.hasMore && s.more && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => go(s.more)}
                  >
                    See all
                  </button>
                )}
              </div>
              {s.rows.map((r) => {
                index++;
                const i = index;
                return (
                  <button
                    key={r.key}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    className={`global-search-row${i === active ? ' active' : ''}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(r.to)}
                  >
                    <span className="global-search-text">
                      <span className="global-search-primary">{r.primary}</span>
                      {r.secondary && (
                        <span className="global-search-secondary">
                          {r.secondary}
                        </span>
                      )}
                    </span>
                    {r.pill}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
