import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Trash2 } from 'lucide-react';

import clientsApi from '../services/clientsApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import useListQuery from '../hooks/useListQuery';
import { CLIENT_STATUS, optionsOf } from '../constants/labels';
import { formatDate } from '../utils/format';
import Pill from '../components/Pill';
import SearchInput from '../components/SearchInput';
import SortHeader from '../components/SortHeader';
import Pagination from '../components/Pagination';
import ConfirmDialog from '../components/ConfirmDialog';
import ClientForm from '../components/ClientForm';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

export default function Clients() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const { filters, setFilter, toggleSort, data, loading, error, reload } = useListQuery(
    clientsApi.list,
    { search: searchParams.get('search') || '', status: '', sortBy: 'name', sortDir: 'asc' }
  );

  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  // Success messages show as toasts.
  const setNotice = useNotice();

  const clients = data?.clients ?? [];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Clients</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {isAdmin ? 'Every client the agency works with.' : 'Clients connected to your projects and tasks.'}
          </p>
        </div>
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
            <Plus size={15} />
            New client
          </button>
        )}
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="toolbar">
        <SearchInput
          value={filters.search}
          onChange={(search) => setFilter({ search })}
          placeholder="Search name, code, contact, email, phone…"
          width={280}
        />
        <select
          className="select"
          value={filters.status}
          onChange={(e) => setFilter({ status: e.target.value })}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {optionsOf(CLIENT_STATUS).map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {(filters.search || filters.status) && (
          <button type="button" className="btn" onClick={() => setFilter({ search: '', status: '' })}>
            Clear filters
          </button>
        )}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeader field="clientCode" label="Code" filters={filters} onSort={toggleSort} />
              <SortHeader field="name" label="Client" filters={filters} onSort={toggleSort} />
              <th>Contact</th>
              <SortHeader field="status" label="Status" filters={filters} onSort={toggleSort} />
              <th>Projects</th>
              <th>Tasks</th>
              <SortHeader field="startDate" label="Since" filters={filters} onSort={toggleSort} />
              {isAdmin && <th aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {loading && !data && (
              <tr><td colSpan={8}><Loading block /></td></tr>
            )}
            {!loading && clients.length === 0 && (
              <tr>
                <td colSpan={8} className="empty">
                  {filters.search || filters.status ? 'No clients match these filters.' : 'No clients yet.'}
                </td>
              </tr>
            )}
            {clients.map((c) => (
              <tr key={c.id}>
                <td className="muted">{c.clientCode || '—'}</td>
                <td>
                  <Link to={`/clients/${c.id}`} className="link">{c.name}</Link>
                </td>
                <td>
                  {c.contactPerson || <span className="muted">—</span>}
                  {(c.phone || c.email) && (
                    <div className="muted" style={{ fontSize: 12 }}>{c.phone || c.email}</div>
                  )}
                </td>
                <td><Pill map={CLIENT_STATUS} value={c.status} /></td>
                <td>{c.projectCount}</td>
                <td>{c.taskCount}</td>
                <td className="muted">{formatDate(c.startDate)}</td>
                {isAdmin && (
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button type="button" className="btn btn-sm" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
                      <Pencil size={13} /> Edit
                    </button>{' '}
                    <button type="button" className="btn btn-sm" onClick={() => setDeleting(c)} aria-label={`Delete ${c.name}`}>
                      <Trash2 size={13} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination pagination={data?.pagination} onChange={(page) => setFilter({ page })} />

      {editing && (
        <ClientForm
          client={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={(saved, message) => {
            const wasNew = !editing.id;
            setEditing(null);
            setNotice(message);
            // A new client opens straight into its 360° page; an edit stays on the list.
            if (wasNew) navigate(`/clients/${saved.id}`);
            else reload();
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete client"
          danger
          confirmLabel="Delete permanently"
          message={
            <>
              Delete <strong>{deleting.name}</strong>? This cannot be undone. Clients that still have
              projects or tasks cannot be deleted — set them to <em>Inactive</em> instead.
            </>
          }
          onConfirm={async () => {
            try {
              await clientsApi.remove(deleting.id);
              setNotice(`${deleting.name} deleted.`);
              reload();
            } catch (e) {
              throw new Error(apiErrorMessage(e, 'Could not delete the client'));
            }
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
