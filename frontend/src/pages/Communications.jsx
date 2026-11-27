import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Pencil } from 'lucide-react';

import communicationsApi from '../services/communicationsApi';
import clientsApi from '../services/clientsApi';
import projectsApi from '../services/projectsApi';
import useListQuery from '../hooks/useListQuery';
import { COMM_TYPE_PILL, optionsOf } from '../constants/labels';
import SearchInput from '../components/SearchInput';
import Pagination from '../components/Pagination';
import Modal from '../components/Modal';
import CommunicationForm from '../components/communications/CommunicationForm';
import { CommunicationTable, CommunicationDetailView } from '../components/communications/CommunicationViews';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

const EMPTY = { search: '', type: '', clientId: '', projectId: '', from: '', to: '', followUp: '' };

export default function Communications() {
  const [params] = useSearchParams();
  const { filters, setFilter, data, loading, error, reload } = useListQuery(communicationsApi.list, {
    ...EMPTY,
    search: params.get('search') || '',
    clientId: params.get('clientId') || '',
    projectId: params.get('projectId') || '',
    followUp: params.get('followUp') || '',
  }, { pageSize: 15 });

  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [viewing, setViewing] = useState(null);
  const [editing, setEditing] = useState(null); // null | {} (new) | record
  // Success messages show as toasts.
  const setNotice = useNotice();

  useEffect(() => {
    clientsApi.options().then(setClients).catch(() => {});
  }, []);
  useEffect(() => {
    projectsApi.options(filters.clientId ? { clientId: filters.clientId } : {}).then(setProjects).catch(() => {});
  }, [filters.clientId]);

  const items = data?.communications || [];
  const hasFilters = Object.keys(EMPTY).some((k) => filters[k]);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Communications</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            WhatsApp messages, calls, emails and meetings with clients, logged by the team.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
          <Plus size={15} /> Log communication
        </button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="toolbar">
        <SearchInput value={filters.search} onChange={(search) => setFilter({ search })} placeholder="Search message, notes, client, project…" width={260} />
        <select className="select" value={filters.type} onChange={(e) => setFilter({ type: e.target.value })} aria-label="Filter by type">
          <option value="">All types</option>
          {optionsOf(COMM_TYPE_PILL).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="select" value={filters.clientId} onChange={(e) => setFilter({ clientId: e.target.value, projectId: '' })} aria-label="Filter by client">
          <option value="">All clients</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="select" value={filters.projectId} onChange={(e) => setFilter({ projectId: e.target.value })} aria-label="Filter by project">
          <option value="">All projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          From <input type="date" className="input" style={{ width: 'auto', minWidth: 0 }} value={filters.from} onChange={(e) => setFilter({ from: e.target.value })} />
        </label>
        <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          to <input type="date" className="input" style={{ width: 'auto', minWidth: 0 }} value={filters.to} onChange={(e) => setFilter({ to: e.target.value })} />
        </label>
        <select className="select" value={filters.followUp} onChange={(e) => setFilter({ followUp: e.target.value })} aria-label="Follow-ups">
          <option value="">Any follow-up</option>
          <option value="due">Follow-up due</option>
          <option value="upcoming">Follow-up upcoming</option>
          <option value="any">Has a follow-up</option>
        </select>
        {hasFilters && <button type="button" className="btn" onClick={() => setFilter(EMPTY)}>Clear filters</button>}
        {loading && <Loading />}
      </div>

      {data && <CommunicationTable items={items} onOpen={setViewing} />}
      <Pagination pagination={data?.pagination} onChange={(page) => setFilter({ page })} />

      {viewing && (
        <Modal
          title="Communication"
          onClose={() => setViewing(null)}
          width={600}
          footer={
            viewing.canEdit && (
              <button type="button" className="btn btn-primary" onClick={() => { setEditing(viewing); setViewing(null); }}>
                <Pencil size={14} /> Edit
              </button>
            )
          }
        >
          <CommunicationDetailView communication={viewing} />
        </Modal>
      )}

      {editing && (
        <CommunicationForm
          communication={editing.id ? editing : null}
          defaults={{ clientId: filters.clientId, projectId: filters.projectId }}
          onClose={() => setEditing(null)}
          onSaved={(saved, message) => {
            setEditing(null);
            setNotice(message);
            reload();
            setViewing(saved);
          }}
        />
      )}
    </div>
  );
}
