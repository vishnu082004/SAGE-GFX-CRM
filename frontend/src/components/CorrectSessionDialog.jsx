import React, { useState } from 'react';

import attendanceApi from '../services/attendanceApi';
import { apiErrorMessage } from '../services/api';
import { formatDateTime, formatMinutes } from '../utils/format';
import Modal from './Modal';

/** ISO instant -> value for <input type="datetime-local"> in local time. */
function toLocalInput(value) {
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Admin fix for a missed (or wrong) logout. The API records who corrected it
 * and the previous values in the session notes.
 */
export default function CorrectSessionDialog({
  session,
  employeeName,
  onClose,
  onSaved,
}) {
  const [logoutAt, setLogoutAt] = useState(
    toLocalInput(session.logoutAt || session.loginAt)
  );
  const [notes, setNotes] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const previewMinutes = Math.max(
    0,
    Math.floor((new Date(logoutAt) - new Date(session.loginAt)) / 60000)
  );

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await attendanceApi.correctSession(session.id, {
        // datetime-local has no zone; the Date constructor reads it as local time.
        logoutAt: new Date(logoutAt).toISOString(),
        notes: notes.trim() || undefined,
      });
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not correct the session'));
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Correct logout time"
      onClose={saving ? () => {} : onClose}
      width={460}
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
            type="button"
            className="btn btn-primary"
            onClick={save}
            disabled={saving || !logoutAt}
          >
            {saving ? 'Saving…' : 'Save correction'}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <dl className="kv" style={{ marginBottom: 16 }}>
        {employeeName && (
          <>
            <dt>Employee</dt>
            <dd>{employeeName}</dd>
          </>
        )}
        <dt>Login</dt>
        <dd>{formatDateTime(session.loginAt)}</dd>
        <dt>Recorded logout</dt>
        <dd>{session.logoutAt ? formatDateTime(session.logoutAt) : 'None'}</dd>
      </dl>
      {session.notes && (
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          {session.notes}
        </p>
      )}

      <div className="field">
        <label htmlFor="cs-logout">Actual logout time</label>
        <input
          id="cs-logout"
          type="datetime-local"
          className="input"
          value={logoutAt}
          onChange={(e) => setLogoutAt(e.target.value)}
        />
        <span className="hint">
          Working duration will be {formatMinutes(previewMinutes)}.
        </span>
      </div>

      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor="cs-notes">Reason</label>
        <input
          id="cs-notes"
          className="input"
          value={notes}
          maxLength={500}
          placeholder="e.g. Confirmed with the employee they left at 6 pm"
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
    </Modal>
  );
}
