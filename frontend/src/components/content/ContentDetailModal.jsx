import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2, MessageSquarePlus } from 'lucide-react';

import contentApi from '../../services/contentApi';
import { apiErrorMessage } from '../../services/api';
import { todayKey } from '../../utils/format';
import Modal from '../Modal';
import ConfirmDialog from '../ConfirmDialog';
import { ContentDetailView } from './ContentViews';
import ProductionDeadlinePreview from './ProductionDeadlinePreview';
import CommunicationForm from '../communications/CommunicationForm';
import { useNotice } from '../../context/ToastContext';
import { Loading } from '../States';

/**
 * Workflow step forms. `decision` steps record what the CLIENT said — clients
 * never log in; an employee enters the feedback on their behalf.
 */
const ACTION_UI = {
  submit_plan: { label: 'Send plan to client', hint: 'Mark the plan as shared with the client for review.', fields: ['note'] },
  record_plan_feedback: { label: 'Record client feedback on plan', decision: true, fields: ['decision', 'feedback'] },
  assign_production: { label: 'Assign production', fields: ['designer'] },
  submit_production: { label: 'Submit for SMM review', hint: 'The creative is ready for the SMM team to check.', fields: ['note'] },
  smm_review: { label: 'SMM review', decision: true, internal: true, fields: ['decision', 'feedback'] },
  record_final_feedback: { label: 'Record client feedback on final', decision: true, fields: ['decision', 'feedback'] },
  publish: { label: 'Mark as published', fields: ['publishedDate', 'postLink'] },
  cancel: { label: 'Cancel content', danger: true, fields: ['reason'] },
};

export default function ContentDetailModal({ item, options, onClose, onChanged, onEdit }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(null);
  // Success messages show as toasts.
  const setNotice = useNotice();
  const [activeAction, setActiveAction] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [loggingComm, setLoggingComm] = useState(false);

  // The hidden ID is only ever used here, to address API calls.
  const load = useCallback(async () => {
    try {
      setDetail(await contentApi.detail(item.id));
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load this content'));
    }
  }, [item.id]);

  useEffect(() => {
    load();
  }, [load]);

  const title = detail?.item?.topic || item.topic;

  return (
    <>
      <Modal title={title} onClose={onClose} width={720}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {!detail && !error && <Loading block />}

        {detail && (
          <>
            <div className="action-bar">
                {detail.permissions.actions.map((a) => (
                  <button
                    key={a}
                    type="button"
                    className={`btn btn-sm ${ACTION_UI[a]?.danger ? '' : activeAction === a ? 'btn-primary' : ''}`}
                    onClick={() => setActiveAction(activeAction === a ? null : a)}
                  >
                    {ACTION_UI[a]?.label || a}
                  </button>
                ))}
                <span style={{ flex: 1 }} />
                {detail.item.client && (
                  <button type="button" className="btn btn-sm" onClick={() => setLoggingComm(true)}>
                    <MessageSquarePlus size={13} /> Log communication
                  </button>
                )}
                {detail.permissions.canEdit && onEdit && (
                  <button type="button" className="btn btn-sm" onClick={() => onEdit(detail.item)}>
                    <Pencil size={13} /> Edit
                  </button>
                )}
                {detail.permissions.canDelete && (
                  <button type="button" className="btn btn-sm" onClick={() => setConfirmDelete(true)} aria-label="Delete content">
                    <Trash2 size={13} />
                  </button>
                )}
              </div>

            {activeAction && (
              <ActionForm
                action={activeAction}
                item={detail.item}
                options={options}
                onCancel={() => setActiveAction(null)}
                onDone={(next, message) => {
                  setDetail(next);
                  setActiveAction(null);
                  setNotice(message);
                  setError(null);
                  onChanged();
                }}
              />
            )}

            <ContentDetailView detail={detail} />
          </>
        )}
      </Modal>

      {loggingComm && detail && (
        <CommunicationForm
          // The content's hidden id is passed in memory only, to pre-select it.
          defaults={{ clientId: detail.item.client.id, contentId: item.id }}
          onClose={() => setLoggingComm(false)}
          onSaved={(_, message) => {
            setLoggingComm(false);
            setNotice(message);
            load();
          }}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete content"
          danger
          confirmLabel="Delete from calendar"
          message={`Delete "${title}"? It is removed from the Google Sheet, and its history and revisions are deleted. An open production task is cancelled.`}
          onConfirm={async () => {
            try {
              await contentApi.remove(item.id);
              onChanged('Content deleted.');
              onClose();
            } catch (e) {
              throw new Error(apiErrorMessage(e, 'Could not delete the content'));
            }
          }}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}

function ActionForm({ action, item, options, onCancel, onDone }) {
  const ui = ACTION_UI[action] || { label: action, fields: [] };
  const [values, setValues] = useState({
    decision: '',
    feedback: '',
    note: '',
    reason: '',
    designerId: item.designer ? String(item.designer.id) : '',
    publishedDate: todayKey(),
    postLink: item.postLink || '',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError(null);

    const payload = {};
    const has = (f) => ui.fields.includes(f);
    if (has('decision')) {
      if (!values.decision) return setError('Choose the decision.');
      if (values.decision === 'changes_requested' && !values.feedback.trim()) {
        return setError(ui.internal ? 'Describe what needs to change.' : 'Enter the client’s feedback.');
      }
      payload.decision = values.decision;
      payload.feedback = values.feedback;
    }
    if (has('note')) payload.note = values.note;
    if (has('reason')) payload.reason = values.reason;
    if (has('designer')) {
      if (!values.designerId) return setError('Choose who will produce this.');
      payload.designerId = Number(values.designerId);
    }
    if (has('publishedDate')) {
      payload.publishedDate = values.publishedDate;
      payload.postLink = values.postLink;
    }

    setBusy(true);
    try {
      const next = await contentApi.action(item.id, action, payload);
      onDone(next, `${ui.label}: done.`);
    } catch (err) {
      setError(apiErrorMessage(err, 'The step could not be completed'));
      setBusy(false);
    }
    return undefined;
  }

  const who = ui.internal ? 'SMM team' : 'client';

  return (
    <form className="action-form" onSubmit={submit}>
      <h3 className="section-title" style={{ marginTop: 0 }}>{ui.label}</h3>
      {ui.hint && <p className="muted" style={{ margin: '0 0 10px', fontSize: 13 }}>{ui.hint}</p>}
      {ui.decision && !ui.internal && (
        <p className="muted" style={{ margin: '0 0 10px', fontSize: 13 }}>
          Clients don’t log in — record what the client told you (WhatsApp, call, email, meeting).
        </p>
      )}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {ui.fields.includes('decision') && (
        <div className="field">
          <span style={{ fontSize: 13, fontWeight: 600 }}>Decision of the {who}</span>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <label className="radio">
              <input type="radio" name="decision" value="approved" checked={values.decision === 'approved'} onChange={set('decision')} /> Approved
            </label>
            <label className="radio">
              <input type="radio" name="decision" value="changes_requested" checked={values.decision === 'changes_requested'} onChange={set('decision')} />
              {action === 'record_final_feedback' ? ' Revision needed' : ' Changes requested'}
            </label>
          </div>
        </div>
      )}
      {ui.fields.includes('feedback') && (
        <div className="field">
          <label htmlFor="af-feedback">{ui.internal ? 'Review notes' : 'Client feedback'}{values.decision === 'changes_requested' ? ' *' : ''}</label>
          <textarea id="af-feedback" className="textarea" style={{ minHeight: 70 }} value={values.feedback} onChange={set('feedback')} maxLength={5000} />
        </div>
      )}
      {ui.fields.includes('designer') && (
        <div className="field">
          <label htmlFor="af-designer">Graphic designer / video or reel editor *</label>
          <select id="af-designer" className="select" value={values.designerId} onChange={set('designerId')}>
            <option value="">Select…</option>
            {options.people.filter((p) => p.productionStaff).map((p) => (
              <option key={p.id} value={p.id}>{p.name}{p.department ? ` (${p.department})` : ''}</option>
            ))}
          </select>
          <ProductionDeadlinePreview
            finalDeadline={item.finalDeadline}
            emptyText="This content has no final deadline. Edit it and set one first — production cannot be scheduled without it."
          />
          <span className="hint">
            A production task (subtask of the content task) is created automatically for the person you choose.
          </span>
        </div>
      )}
      {ui.fields.includes('publishedDate') && (
        <div className="grid-2">
          <div className="field">
            <label htmlFor="af-pubdate">Published on</label>
            <input id="af-pubdate" type="date" className="input" value={values.publishedDate} onChange={set('publishedDate')} />
          </div>
          <div className="field">
            <label htmlFor="af-link">Post link</label>
            <input id="af-link" type="url" className="input" placeholder="https://" value={values.postLink} onChange={set('postLink')} />
          </div>
        </div>
      )}
      {ui.fields.includes('note') && (
        <div className="field">
          <label htmlFor="af-note">Note (optional)</label>
          <input id="af-note" className="input" value={values.note} onChange={set('note')} maxLength={5000} />
        </div>
      )}
      {ui.fields.includes('reason') && (
        <div className="field">
          <label htmlFor="af-reason">Reason</label>
          <input id="af-reason" className="input" value={values.reason} onChange={set('reason')} maxLength={5000} />
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-sm" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className={`btn btn-sm ${ui.danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>
          {busy ? 'Saving…' : 'Confirm'}
        </button>
      </div>
    </form>
  );
}
