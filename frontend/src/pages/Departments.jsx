import React, { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Search } from 'lucide-react';

import departmentsApi from '../services/departmentsApi';
import { apiErrorMessage } from '../services/api';
import Modal from '../components/Modal';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

// Mirrors the backend schema; duplicated rather than shared because front and
// back are separate packages.
const schema = z.object({ description: z.string().trim().max(255).optional() });

export default function Departments() {
  const [departments, setDepartments] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Success messages show as toasts.
  const setNotice = useNotice();
  const [editing, setEditing] = useState(null);

  const load = useCallback(async (searchTerm) => {
    setLoading(true);
    setError(null);
    try {
      setDepartments(await departmentsApi.list(searchTerm ? { search: searchTerm } : {}));
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load departments'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced so typing in the search box does not fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => load(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search, load]);

  function handleSaved(message) {
    setEditing(null);
    setNotice(message);
    load(search.trim());
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Departments</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            The service departments employees and projects are assigned to.
          </p>
        </div>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="toolbar">
        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--color-text-muted)',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 32, minWidth: 240 }}
            placeholder="Search departments…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search departments"
          />
        </div>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Description</th>
              <th>Employees</th>
              <th>Projects</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={5}><Loading block /></td>
              </tr>
            )}
            {!loading && departments.length === 0 && (
              <tr>
                <td colSpan={5} className="empty">
                  {search ? `No departments match “${search}”.` : 'No departments yet.'}
                </td>
              </tr>
            )}
            {!loading &&
              departments.map((dept) => (
                <tr key={dept.id}>
                  <td style={{ fontWeight: 600 }}>{dept.name}</td>
                  <td className="muted">{dept.description || '—'}</td>
                  <td>{dept.employeeCount}</td>
                  <td>{dept.projectCount}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setEditing(dept)}
                      aria-label={`Edit ${dept.name}`}
                    >
                      <Pencil size={13} />
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <DepartmentForm
          department={editing}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}

function DepartmentForm({ department, onClose, onSaved }) {
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      description: department?.description ?? '',
    },
  });

  async function onSubmit(values) {
    setServerError(null);
    try {
      await departmentsApi.update(department.id, values);
      onSaved(`Department ${department.name} updated.`);
    } catch (err) {
      setServerError(apiErrorMessage(err, 'Could not save the department'));
    }
  }

  return (
    <Modal
      title={`Edit ${department.name}`}
      onClose={onClose}
      width={460}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button
            type="submit"
            form="department-form"
            className="btn btn-primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      {serverError && (
        <div className="alert alert-error" role="alert">
          {serverError}
        </div>
      )}

      <form id="department-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="field">
          <label>Department</label>
          <input className="input" value={department.name} readOnly />
        </div>

        <div className="field">
          <label htmlFor="dept-desc">Description</label>
          <input id="dept-desc" className="input" {...register('description')} />
          {errors.description && (
            <span className="field-error">{errors.description.message}</span>
          )}
        </div>
      </form>
    </Modal>
  );
}
