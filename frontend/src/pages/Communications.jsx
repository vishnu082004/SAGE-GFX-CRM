import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Pencil } from 'lucide-react';

import communicationsApi from '../services/communicationsApi';
import useListQuery from '../hooks/useListQuery';
import Pagination from '../components/Pagination';
import Modal from '../components/Modal';
import CommunicationForm from '../components/communications/CommunicationForm';
import {
  CommunicationTable,
  CommunicationDetailView,
} from '../components/communications/CommunicationViews';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

const EMPTY = {
  search: '',
  type: '',
  clientId: '',
  projectId: '',
  from: '',
  to: '',
  followUp: '',
};
const TYPE_FILTERS = [
  ['', 'All'],
  ['meeting', 'Meeting'],
  ['email', 'Email'],
  ['phone', 'Phone'],
];

export default function Communications() {
  const [params] = useSearchParams();
  const { filters, setFilter, data, loading, error, reload } = useListQuery(
    communicationsApi.list,
    {
      ...EMPTY,
      search: params.get('search') || '',
      clientId: params.get('clientId') || '',
      projectId: params.get('projectId') || '',
      followUp: params.get('followUp') || '',
    },
    { pageSize: 15 }
  );

  const [viewing, setViewing] = useState(null);
  const [editing, setEditing] = useState(null); // null | {} (new) | record
  // Success messages show as toasts.
  const setNotice = useNotice();

  const items = data?.communications || [];
  const hasFilters = Object.keys(EMPTY).some((k) => filters[k]);

  return (
    <div className="communications-page">
      <div className="page-head">
        <div>
          <h1>Communications</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            Centralized log of client calls, emails, and review meetings
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setEditing({})}
        >
          <Plus size={15} /> Log Communication
        </button>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div
        className="communications-filter-row"
        role="group"
        aria-label="Filter communications by type"
      >
        {TYPE_FILTERS.map(([value, text]) => (
          <button
            key={value || 'all'}
            className={`btn btn-sm communication-type-filter${filters.type === value ? ' active' : ''}`}
            type="button"
            aria-pressed={filters.type === value}
            onClick={() => setFilter({ type: value })}
          >
            {text}
          </button>
        ))}
        {hasFilters && (
          <button
            type="button"
            className="btn btn-sm communications-clear"
            onClick={() => setFilter(EMPTY)}
          >
            Clear filters
          </button>
        )}
        {loading && <Loading />}
      </div>

      {data && (
        <div className="communications-reference-cards">
          <CommunicationTable items={items} onOpen={setViewing} />
        </div>
      )}
      <Pagination
        pagination={data?.pagination}
        onChange={(page) => setFilter({ page })}
      />

      {viewing && (
        <Modal
          title="Communication"
          onClose={() => setViewing(null)}
          width={600}
          footer={
            viewing.canEdit && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setEditing(viewing);
                  setViewing(null);
                }}
              >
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
          defaults={{
            clientId: filters.clientId,
            projectId: filters.projectId,
          }}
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
