import React, { useEffect, useState } from 'react';

import communicationsApi from '../../services/communicationsApi';
import clientsApi from '../../services/clientsApi';
import projectsApi from '../../services/projectsApi';
import contentApi from '../../services/contentApi';
import { apiErrorMessage } from '../../services/api';
import { COMM_TYPE_PILL, optionsOf } from '../../constants/labels';
import { todayKey } from '../../utils/format';
import Modal from '../Modal';

function nowTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Log or edit a communication.
 *
 * `defaults` may carry clientId, projectId and contentId (a Content Calendar
 * id). Content options are keyed by their POSITION in the list, not by id, so
 * the sheet id never appears in the DOM — not even as an <option value>.
 */
export default function CommunicationForm({
  communication,
  defaults = {},
  onClose,
  onSaved,
}) {
  const isEdit = !!communication;
  const [values, setValues] = useState(() => ({
    clientId: String(communication?.client.id ?? defaults.clientId ?? ''),
    projectId: String(communication?.project?.id ?? defaults.projectId ?? ''),
    commType: communication?.commType ?? 'whatsapp',
    commDate: communication?.commDate ?? todayKey(),
    commTime: communication?.commTime ?? (isEdit ? '' : nowTime()),
    message: communication?.message ?? '',
    notes: communication?.notes ?? '',
    followUpDate: communication?.followUpDate ?? '',
  }));
  // The content selection is held as the item itself; the id stays in memory.
  const wantedContentId =
    communication?.content?.id ?? defaults.contentId ?? null;
  const [contentIndex, setContentIndex] = useState('');

  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [contentItems, setContentItems] = useState([]);
  const [contentNote, setContentNote] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  useEffect(() => {
    clientsApi
      .options()
      .then(setClients)
      .catch(() => setError('Could not load clients'));
  }, []);

  useEffect(() => {
    if (!values.clientId) {
      setProjects([]);
      setContentItems([]);
      return undefined;
    }
    let cancelled = false;
    projectsApi
      .options({ clientId: values.clientId })
      .then((p) => !cancelled && setProjects(p))
      .catch(() => {});

    setContentNote(null);
    contentApi
      .list({ clientId: values.clientId })
      .then((d) => {
        if (cancelled) return;
        setContentItems(d.items);
        const idx = wantedContentId
          ? d.items.findIndex((i) => i.id === wantedContentId)
          : -1;
        setContentIndex(idx >= 0 ? String(idx) : '');
      })
      .catch((err) => {
        if (cancelled) return;
        setContentItems([]);
        // The calendar may be unavailable (not connected, sheet down): the
        // communication can still be logged without a content link.
        setContentNote(
          wantedContentId
            ? 'The content calendar is unavailable, so the existing content link is kept unchanged.'
            : `Content can’t be linked right now: ${apiErrorMessage(err, 'calendar unavailable')}`
        );
      });
    return () => {
      cancelled = true;
    };
  }, [values.clientId, wantedContentId]);

  function onClientChange(e) {
    setValues((v) => ({ ...v, clientId: e.target.value, projectId: '' }));
    setContentIndex('');
  }

  async function submit(e) {
    e.preventDefault();
    setError(null);
    if (!values.clientId) return setError('Choose a client.');
    if (!values.message.trim() && !values.notes.trim())
      return setError('Enter a message or notes.');
    if (values.followUpDate && values.followUpDate < values.commDate)
      return setError(
        'The follow-up date cannot be before the communication date.'
      );

    const payload = {
      ...values,
      clientId: Number(values.clientId),
      projectId: values.projectId ? Number(values.projectId) : null,
    };
    // Only send contentId when the list loaded; otherwise leave an existing link alone.
    if (!contentNote) {
      payload.contentId =
        contentIndex !== ''
          ? (contentItems[Number(contentIndex)]?.id ?? null)
          : null;
    } else if (!isEdit) {
      payload.contentId = null;
    }

    setSaving(true);
    try {
      const saved = isEdit
        ? await communicationsApi.update(communication.id, payload)
        : await communicationsApi.create(payload);
      onSaved(
        saved,
        isEdit ? 'Communication updated.' : 'Communication logged.'
      );
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save the communication'));
      setSaving(false);
    }
    return undefined;
  }

  return (
    <Modal
      title={isEdit ? 'Edit communication' : 'Log communication'}
      onClose={onClose}
      width={620}
      footer={
        <>
          <button
            type="button"
            className="btn"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="comm-form"
            className="btn btn-primary"
            disabled={saving}
          >
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Log communication'}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <form id="comm-form" onSubmit={submit} noValidate>
        <div className="field">
          <span style={{ fontSize: 13, fontWeight: 600 }}>Type *</span>
          <div
            className="segmented"
            role="group"
            aria-label="Communication type"
            style={{ flexWrap: 'wrap' }}
          >
            {optionsOf(COMM_TYPE_PILL).map((o) => (
              <button
                key={o.value}
                type="button"
                className={values.commType === o.value ? 'active' : ''}
                aria-pressed={values.commType === o.value}
                onClick={() => setValues((v) => ({ ...v, commType: o.value }))}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="cm-client">Client *</label>
            <select
              id="cm-client"
              className="select"
              value={values.clientId}
              onChange={onClientChange}
            >
              <option value="">Select a client…</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cm-project">Project</label>
            <select
              id="cm-project"
              className="select"
              value={values.projectId}
              onChange={set('projectId')}
              disabled={!values.clientId}
            >
              <option value="">— None —</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="cm-content">Content</label>
          <select
            id="cm-content"
            className="select"
            value={contentIndex}
            onChange={(e) => setContentIndex(e.target.value)}
            disabled={!values.clientId || !!contentNote}
          >
            <option value="">— None —</option>
            {contentItems.map((item, index) => (
              <option key={item.id} value={index}>
                {item.topic}
                {item.contentDate ? ` · ${item.contentDate}` : ''}
                {item.platform ? ` · ${item.platform}` : ''}
              </option>
            ))}
          </select>
          {contentNote && <span className="hint">{contentNote}</span>}
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="cm-date">Date *</label>
            <input
              id="cm-date"
              type="date"
              className="input"
              value={values.commDate}
              max={todayKey()}
              onChange={set('commDate')}
            />
          </div>
          <div className="field">
            <label htmlFor="cm-time">Time</label>
            <input
              id="cm-time"
              type="time"
              className="input"
              value={values.commTime}
              onChange={set('commTime')}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="cm-message">Message</label>
          <textarea
            id="cm-message"
            className="textarea"
            value={values.message}
            onChange={set('message')}
            maxLength={10000}
            placeholder="What the client said, or what was sent to them"
          />
        </div>

        <div className="field">
          <label htmlFor="cm-notes">Notes</label>
          <textarea
            id="cm-notes"
            className="textarea"
            style={{ minHeight: 60 }}
            value={values.notes}
            onChange={set('notes')}
            maxLength={10000}
            placeholder="Internal notes, next steps"
          />
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="cm-follow">Follow-up date</label>
          <input
            id="cm-follow"
            type="date"
            className="input"
            style={{ maxWidth: 220 }}
            value={values.followUpDate}
            min={values.commDate}
            onChange={set('followUpDate')}
          />
        </div>
      </form>
    </Modal>
  );
}
