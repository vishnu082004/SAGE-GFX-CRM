import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Basic modal: Escape closes it, focus moves inside on open, and the page
 * behind stops scrolling. Clicking the backdrop does NOT close it — these
 * modals hold half-typed forms, and a stray click losing the work is worse
 * than an extra click on Cancel. Focus returns to what opened it on close.
 */
export default function Modal({
  title,
  onClose,
  children,
  footer,
  width,
  className = '',
  backdropClassName = '',
}) {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        // Only the top-most modal reacts when dialogs are stacked.
        const dialogs = document.querySelectorAll(
          '[role="dialog"][aria-modal="true"]'
        );
        if (dialogs[dialogs.length - 1] === panelRef.current)
          onCloseRef.current();
      }
    }
    document.addEventListener('keydown', onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // First form field if there is one, otherwise the first action.
    const panel = panelRef.current;
    const target =
      panel?.querySelector(
        '.modal-body input:not([type="hidden"]):not(:disabled), .modal-body select:not(:disabled), .modal-body textarea:not(:disabled)'
      ) ||
      panel?.querySelector('.modal-foot button:not(:disabled)') ||
      panel?.querySelector('button');
    target?.focus();

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (
        opener &&
        typeof opener.focus === 'function' &&
        document.contains(opener)
      )
        opener.focus();
    };
  }, []);

  return (
    <div
      className={`modal-backdrop${backdropClassName ? ` ${backdropClassName}` : ''}`}
      role="presentation"
    >
      <div
        className={`modal${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={panelRef}
        style={width ? { maxWidth: width } : undefined}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
