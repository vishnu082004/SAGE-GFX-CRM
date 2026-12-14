import React, { useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import Modal from './Modal';
import { Spinner } from './States';

/**
 * Confirmation for actions that change someone else's access (deactivating an
 * employee, for instance). Stays open and shows the server's message if the
 * action fails, so a rejected action is never mistaken for a completed one.
 */
export default function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onClose,
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function handleConfirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const Icon = danger ? AlertTriangle : HelpCircle;

  return (
    <Modal
      title={title}
      onClose={busy ? () => {} : onClose}
      width={440}
      footer={
        <>
          <button
            type="button"
            className="btn"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className={danger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={handleConfirm}
            disabled={busy}
          >
            {busy && <Spinner />}
            {busy ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      <div className="confirm">
        <span
          className={`confirm-icon${danger ? ' danger' : ''}`}
          aria-hidden="true"
        >
          <Icon size={20} />
        </span>
        <p className="confirm-message">{message}</p>
      </div>
    </Modal>
  );
}
