import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import projectsApi from '../services/projectsApi';
import clientsApi from '../services/clientsApi';
import departmentsApi from '../services/departmentsApi';
import usersApi from '../services/usersApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import { canonicalDepartmentName } from '../constants/contentDepartments';
import { PROJECT_STATUS, PRIORITY, optionsOf } from '../constants/labels';
import { toDateInput } from '../utils/format';
import Modal from './Modal';

const schema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Project name must be at least 2 characters')
      .max(150),
    clientId: z.string().min(1, 'Select a client'),
    departmentId: z.string().optional(),
    projectManagerId: z.string().optional(),
    projectCode: z.string().trim().max(20).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']),
    status: z.enum(Object.keys(PROJECT_STATUS)),
    description: z.string().trim().max(10000).optional(),
    notes: z.string().trim().max(10000).optional(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    message: 'End date cannot be before the start date',
    path: ['endDate'],
  });

const initials = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || '?';

export default function ProjectForm({
  project,
  defaultClientId,
  smmMode = false,
  onClose,
  onSaved,
}) {
  const isEdit = !!project;
  const { user } = useAuth();
  const isSmmUser = canonicalDepartmentName(user?.department?.name) === 'SMM';
  const isSmmFlow = smmMode || isSmmUser;

  const [serverError, setServerError] = useState(null);
  const [options, setOptions] = useState({
    clients: [],
    departments: [],
    users: [],
  });
  const [optionsError, setOptionsError] = useState(null);
  const [memberIds, setMemberIds] = useState(() =>
    (project?.team || []).map((m) => m.user.id)
  );

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: project?.name ?? '',
      clientId: String(project?.client?.id ?? defaultClientId ?? ''),
      departmentId: project?.department ? String(project.department.id) : '',
      projectManagerId: project?.projectManager
        ? String(project.projectManager.id)
        : '',
      projectCode: project?.projectCode ?? '',
      startDate: toDateInput(project?.startDate),
      endDate: toDateInput(project?.endDate),
      priority: project?.priority ?? 'medium',
      status: project?.status ?? 'not_started',
      description: project?.description ?? '',
      notes: project?.notes ?? '',
    },
  });

  useEffect(() => {
    Promise.all([
      clientsApi.options(),
      departmentsApi.list(),
      usersApi.options(),
    ])
      .then(([clients, departments, users]) => {
        setOptions({ clients, departments, users });
        if (!isEdit && isSmmFlow && !watch('departmentId')) {
          const smmDept = (departments || []).find(
            (d) =>
              String(d.name || '')
                .trim()
                .toLowerCase() === 'smm'
          );
          if (smmDept) setValue('departmentId', String(smmDept.id));
        }
      })
      .catch((err) =>
        setOptionsError(apiErrorMessage(err, 'Could not load form options'))
      );
  }, [isEdit, isSmmFlow, setValue, watch]);

  const existingInactive = (project?.team || [])
    .map((m) => m.user)
    .filter((u) => !options.users.some((o) => o.id === u.id));

  const selectableUsers = useMemo(() => {
    const all = [...options.users, ...existingInactive];
    if (!isSmmFlow) return all;
    return [...all].sort((a, b) => {
      const aSmm = (a.department?.name || '').toLowerCase() === 'smm' ? 0 : 1;
      const bSmm = (b.department?.name || '').toLowerCase() === 'smm' ? 0 : 1;
      return aSmm - bSmm || a.name.localeCompare(b.name);
    });
  }, [options.users, existingInactive, isSmmFlow]);

  function toggleMember(id) {
    setMemberIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function onSubmit(values) {
    setServerError(null);
    const payload = {
      ...values,
      clientId: Number(values.clientId),
      departmentId: values.departmentId ? Number(values.departmentId) : null,
      projectManagerId: values.projectManagerId
        ? Number(values.projectManagerId)
        : null,
      memberIds,
    };
    try {
      const saved = isEdit
        ? await projectsApi.update(project.id, payload)
        : await projectsApi.create(payload);
      onSaved(
        saved,
        isEdit ? `${saved.name} updated.` : `${saved.name} created.`
      );
    } catch (err) {
      setServerError(apiErrorMessage(err, 'Could not save the project'));
    }
  }

  const err = (name) =>
    errors[name] && <span className="field-error">{errors[name].message}</span>;

  return (
    <Modal
      title={
        isEdit
          ? `Edit ${project.name}`
          : isSmmFlow
            ? 'New SMM Project'
            : 'Create Project'
      }
      onClose={onClose}
      width={680}
      className="reference-form-modal smm-project-modal"
      footer={
        <>
          <button
            type="button"
            className="btn"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="project-form"
            className="btn btn-primary"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? 'Saving…'
              : isEdit
                ? 'Save Changes'
                : 'Create Project'}
          </button>
        </>
      }
    >
      {(serverError || optionsError) && (
        <div className="alert alert-error" role="alert">
          {serverError || optionsError}
        </div>
      )}

      <form id="project-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="field">
          <label htmlFor="p-name">Project Name *</label>
          <input
            id="p-name"
            className="input"
            placeholder="e.g. Christmas Social Media Campaign"
            aria-invalid={!!errors.name}
            {...register('name')}
          />
          {err('name')}
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-client">Client *</label>
            <select
              id="p-client"
              className="select"
              aria-invalid={!!errors.clientId}
              {...register('clientId')}
            >
              <option value="">Select a client…</option>
              {options.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {isEdit && (
              <span className="hint">
                Changing the client also moves this project’s tasks.
              </span>
            )}
            {err('clientId')}
          </div>
          <div className="field">
            <label htmlFor="p-dept">Department</label>
            <select
              id="p-dept"
              className="select"
              disabled={isSmmUser && !isEdit}
              {...register('departmentId')}
            >
              <option value="">— None —</option>
              {options.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-start">Start Date</label>
            <input
              id="p-start"
              type="date"
              className="input"
              {...register('startDate')}
            />
          </div>
          <div className="field">
            <label htmlFor="p-end">End Date</label>
            <input
              id="p-end"
              type="date"
              className="input"
              aria-invalid={!!errors.endDate}
              {...register('endDate')}
            />
            {err('endDate')}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-priority">Priority</label>
            <select
              id="p-priority"
              className="select"
              {...register('priority')}
            >
              {optionsOf(PRIORITY).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="p-status">Status</label>
            <select id="p-status" className="select" {...register('status')}>
              {optionsOf(PROJECT_STATUS).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <span className="smm-field-label">
            Team Members ({memberIds.length})
          </span>
          {selectableUsers.length === 0 ? (
            <span className="hint">No active employees to assign.</span>
          ) : (
            <div
              className="smm-member-chip-grid"
              role="group"
              aria-label="Team members"
            >
              {selectableUsers.map((u) => {
                const checked = memberIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className={`smm-member-chip${checked ? ' checked' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(u.id)}
                    />
                    <span className="smm-member-avatar">
                      {initials(u.name)}
                    </span>
                    <span className="smm-member-name">{u.name}</span>
                    {u.department?.name && (
                      <span className="smm-member-dept">
                        {u.department.name}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="field">
          <label htmlFor="p-notes">Notes</label>
          <textarea
            id="p-notes"
            className="textarea"
            style={{ minHeight: 68 }}
            placeholder="Add internal project notes or special instructions..."
            {...register('notes')}
          />
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-code">Project Code</label>
            <input id="p-code" className="input" {...register('projectCode')} />
            {!isEdit && (
              <span className="hint">
                Leave blank to generate one automatically.
              </span>
            )}
            {err('projectCode')}
          </div>
          <div className="field">
            <label htmlFor="p-manager">Project Lead / Manager</label>
            <select
              id="p-manager"
              className="select"
              {...register('projectManagerId')}
            >
              <option value="">Unassigned</option>
              {options.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <details className="reference-form-advanced">
          <summary>Project description (optional)</summary>
          <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="p-desc">Description</label>
            <textarea
              id="p-desc"
              className="textarea"
              {...register('description')}
            />
          </div>
        </details>
      </form>
    </Modal>
  );
}
