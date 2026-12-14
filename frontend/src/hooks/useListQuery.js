import { useCallback, useEffect, useRef, useState } from 'react';
import { apiErrorMessage } from '../services/api';

/**
 * Shared state for the searchable, filterable, paginated list pages.
 *
 * - Any filter change resets to page 1.
 * - Requests are debounced, so typing in search does not fire per keystroke.
 * - Out-of-order responses are dropped, so a slow earlier request cannot
 *   overwrite the result of a later one.
 */
export default function useListQuery(
  fetcher,
  initialFilters,
  { pageSize = 10, debounceMs = 300 } = {}
) {
  const [filters, setFilters] = useState({ page: 1, ...initialFilters });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const requestId = useRef(0);

  const load = useCallback(
    async (active) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);

      const params = { limit: pageSize };
      Object.entries(active).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined && v !== false)
          params[k] = v;
      });

      try {
        const result = await fetcher(params);
        if (id === requestId.current) setData(result);
      } catch (err) {
        if (id === requestId.current) {
          setError(apiErrorMessage(err, 'Could not load data'));
          setData(null);
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [fetcher, pageSize]
  );

  useEffect(() => {
    const t = setTimeout(() => load(filters), debounceMs);
    return () => {
      clearTimeout(t);
      // Invalidate immediately on filter changes and unmount, including while
      // the replacement request is still waiting for its debounce.
      requestId.current += 1;
    };
  }, [filters, load, debounceMs]);

  const setFilter = useCallback((patch) => {
    setFilters((prev) => ({ ...prev, ...patch, page: patch.page ?? 1 }));
  }, []);

  const toggleSort = useCallback((field) => {
    setFilters((prev) => ({
      ...prev,
      sortBy: field,
      sortDir: prev.sortBy === field && prev.sortDir === 'asc' ? 'desc' : 'asc',
      page: 1,
    }));
  }, []);

  const reload = useCallback(() => load(filters), [load, filters]);

  return { filters, setFilter, toggleSort, data, loading, error, reload };
}
