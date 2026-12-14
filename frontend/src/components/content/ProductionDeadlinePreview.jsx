import React, { useEffect, useState } from 'react';

import contentApi from '../../services/contentApi';
import { apiErrorMessage } from '../../services/api';
import { formatDate } from '../../utils/format';

/**
 * Shows the production deadline the SERVER calculates for a final deadline.
 * The rules (−2 days, off days, compressed window) are not re-implemented in
 * the browser, so what is shown is always what will be saved.
 */
export default function ProductionDeadlinePreview({
  finalDeadline,
  emptyText,
}) {
  const [state, setState] = useState({
    loading: false,
    result: null,
    error: null,
  });

  useEffect(() => {
    if (!finalDeadline) {
      setState({ loading: false, result: null, error: null });
      return undefined;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    const t = setTimeout(() => {
      contentApi
        .productionDeadline(finalDeadline)
        .then(
          (result) =>
            !cancelled && setState({ loading: false, result, error: null })
        )
        .catch(
          (err) =>
            !cancelled &&
            setState({
              loading: false,
              result: null,
              error: apiErrorMessage(err, 'Cannot calculate'),
            })
        );
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [finalDeadline]);

  if (!finalDeadline) return <span className="hint">{emptyText}</span>;
  if (state.loading)
    return <span className="hint">Calculating production deadline…</span>;
  if (state.error) return <span className="field-error">{state.error}</span>;
  if (!state.result) return null;

  const { productionDeadline, priority, notes } = state.result;
  return (
    <span className="hint">
      Production deadline: <strong>{formatDate(productionDeadline)}</strong> ·
      priority {priority}
      {notes.map((n) => (
        <span key={n} style={{ display: 'block' }}>
          {n}.
        </span>
      ))}
    </span>
  );
}
