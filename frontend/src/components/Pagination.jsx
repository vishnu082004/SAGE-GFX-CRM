import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Page controls driven by the server's pagination block, so the counts shown
 * always match what the API actually returned.
 */
export default function Pagination({ pagination, onChange }) {
  if (!pagination) return null;

  const { page, limit, total, totalPages, hasPrev, hasNext } = pagination;
  const first = total === 0 ? 0 : (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);

  return (
    <div className="pagination">
      <span>
        {total === 0 ? 'No results' : `Showing ${first}–${last} of ${total}`}
      </span>
      <div className="pages">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onChange(page - 1)}
          disabled={!hasPrev}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} />
        </button>
        <span>
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onChange(page + 1)}
          disabled={!hasNext}
          aria-label="Next page"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
