import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Trash2 } from 'lucide-react';

import clientsApi from '../services/clientsApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import useListQuery from '../hooks/useListQuery';
import { CLIENT_STATUS } from '../constants/labels';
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
  const [searchParams, setSearchParams] = useSearchParams();

  const { filters, setFilter, toggleSort, data, loading, error, reload } =
    useListQuery(clientsApi.list, {
      search: searchParams.get('search') || '',
      status: '',
      sortBy: 'name',
      sortDir: 'asc',
    });

  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  // Success messages show as toasts.
  const setNotice = useNotice();

  React.useEffect(() => {
    if (searchParams.get('create') !== '1' || !isAdmin) return;
    setEditing({});
    const next = new URLSearchParams(searchParams);
    next.delete('create');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, isAdmin]);

  const clients = data?.clients ?? [];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Clients</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            Manage agency accounts, subscribed services, and 360° profiles
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setEditing({})}
          >
            <Plus size={15} />
            Add Client
          </button>
        )}
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="toolbar">
        <SearchInput
          value={filters.search}
          onChange={(search) => setFilter({ search })}
          placeholder="Search clients..."
          width={280}
        />
        {filters.search && (
          <button
            type="button"
            className="btn"
            onClick={() => setFilter({ search: '' })}
          >
            Clear filters
          </button>
        )}
      </div>

      <div className="table-wrap clients-table-wrap">
        <table className="table clients-table">
          <thead>
            <tr>
              <SortHeader
                field="name"
                label="Client"
                filters={filters}
                onSort={toggleSort}
              />
              <th>Primary Contact</th>
              <th>Selected Services</th>
              <th>Projects</th>
              <th>Status</th>
              <th>Profile</th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && (
              <tr>
                <td colSpan={6}>
                  <Loading block />
                </td>
              </tr>
            )}
            {!loading && clients.length === 0 && (
              <tr>
                <td colSpan={6} className="empty">
                  {filters.search || filters.status
                    ? 'No clients match these filters.'
                    : 'No clients yet.'}
                </td>
              </tr>
            )}
            {clients.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link to={`/clients/${c.id}`} className="client-name-link">
                    {c.name}
                  </Link>
                  {c.industry && <div className="muted">{c.industry}</div>}
                </td>
                <td>
                  <strong>{c.contactPerson || '—'}</strong>
                  {c.email && <div className="muted">{c.email}</div>}
                </td>
                <td>
                  <div className="client-service-tags">
                    {c.services?.length ? (
                      c.services.map((service) => (
                        <span key={service.id}>{service.name}</span>
                      ))
                    ) : (
                      <span className="muted">No services selected</span>
                    )}
                  </div>
                </td>
                <td>{c.projectCount ?? 0}</td>
                <td>
                  <Pill map={CLIENT_STATUS} value={c.status} />
                </td>
                <td>
                  <Link to={`/clients/${c.id}`} className="client-profile-link">
                    Open 360°
                  </Link>
                  {isAdmin && (
                    <span className="client-admin-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setEditing(c)}
                        aria-label={`Edit ${c.name}`}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setDeleting(c)}
                        aria-label={`Delete ${c.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination
        pagination={data?.pagination}
        onChange={(page) => setFilter({ page })}
      />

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
              Delete <strong>{deleting.name}</strong>? This cannot be undone.
              Clients that still have projects or tasks cannot be deleted — set
              them to <em>Inactive</em> instead.
            </>
          }
          onConfirm={async () => {
            try {
              await clientsApi.remove(deleting.id);
              setNotice(`${deleting.name} deleted.`);
              reload();
            } catch (e) {
              throw new Error(
                apiErrorMessage(e, 'Could not delete the client')
              );
            }
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
