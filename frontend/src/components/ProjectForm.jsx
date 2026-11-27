import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import projectsApi from '../services/projectsApi';
import clientsApi from '../services/clientsApi';
import departmentsApi from '../services/departmentsApi';
import usersApi from '../services/usersApi';
import { apiErrorMessage } from '../services/api';
import { PROJECT_STATUS, PRIORITY, optionsOf } from '../constants/labels';
import { toDateInput } from '../utils/format';
import Modal from './Modal';

const schema = z
  .object({
    name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(150),
    clientId: z.string().min(1, 'Select a client'),
    departmentId: z.string().optional(),
    projectCode: z.string().trim().max(20).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']),
    status: z.enum(Object.keys(PROJECT_STATUS)),
    description: z.string().trim().max(10000).optional(),
    notes: z.string().trim().max(10000).optional(),
  })
  // Same rule the API enforces; caught here so the message sits on the field.
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    message: 'End date cannot be before the start date',
    path: ['endDate'],
  });

export default function ProjectForm({ project, defaultClientId, onClose, onSaved }) {
  const isEdit = !!project;
  const [serverError, setServerError] = useState(null);
  const [options, setOptions] = useState({ clients: [], departments: [], users: [] });
  const [optionsError, setOptionsError] = useState(null);
  const [memberIds, setMemberIds] = useState(() => (project?.team || []).map((m) => m.user.id));

  useEffect(() => {
    Promise.all([clientsApi.options(), departmentsApi.list(), usersApi.options()])
      .then(([clients, departments, users]) => setOptions({ clients, departments, users }))
      .catch((err) => setOptionsError(apiErrorMessage(err, 'Could not load form options')));
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: project?.name ?? '',
      clientId: String(project?.client?.id ?? defaultClientId ?? ''),
      departmentId: project?.department ? String(project.department.id) : '',
      projectCode: project?.projectCode ?? '',
      startDate: toDateInput(project?.startDate),
      endDate: toDateInput(project?.endDate),
      priority: project?.priority ?? 'medium',
      status: project?.status ?? 'not_started',
      description: project?.description ?? '',
      notes: project?.notes ?? '',
    },
  });

  // Team members who have since been deactivated are not in the "active users"
  // options, but must stay visible (and removable) on an existing project.
  const existingInactive = (project?.team || [])
    .map((m) => m.user)
    .filter((u) => !options.users.some((o) => o.id === u.id));
  const selectableUsers = [...options.users, ...existingInactive];

  function toggleMember(id) {
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function onSubmit(values) {
    setServerError(null);
    const payload = {
      ...values,
      clientId: Number(values.clientId),
      departmentId: values.departmentId ? Number(values.departmentId) : null,
      memberIds,
    };
    try {
      const saved = isEdit
        ? await projectsApi.update(project.id, payload)
        : await projectsApi.create(payload);
      onSaved(saved, isEdit ? `${saved.name} updated.` : `${saved.name} created.`);
    } catch (err) {
      setServerError(apiErrorMessage(err, 'Could not save the project'));
    }
  }

  const err = (name) => errors[name] && <span className="field-error">{errors[name].message}</span>;

  return (
    <Modal
      title={isEdit ? `Edit ${project.name}` : 'New project'}
      onClose={onClose}
      width={640}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={isSubmitting}>Cancel</button>
          <button type="submit" form="project-form" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : isEdit ? 'Save changes' : 'Create project'}
          </button>
        </>
      }
    >
      {(serverError || optionsError) && (
        <div className="alert alert-error" role="alert">{serverError || optionsError}</div>
      )}

      <form id="project-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="field">
          <label htmlFor="p-name">Project name *</label>
          <input id="p-name" className="input" aria-invalid={!!errors.name} {...register('name')} />
          {err('name')}
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-client">Client *</label>
            <select id="p-client" className="select" aria-invalid={!!errors.clientId} {...register('clientId')}>
              <option value="">Select a client…</option>
              {options.clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {isEdit && <span className="hint">Changing the client also moves this project’s tasks.</span>}
            {err('clientId')}
          </div>
          <div className="field">
            <label htmlFor="p-dept">Department</label>
            <select id="p-dept" className="select" {...register('departmentId')}>
              <option value="">— None —</option>
              {options.departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-start">Start date</label>
            <input id="p-start" type="date" className="input" {...register('startDate')} />
          </div>
          <div className="field">
            <label htmlFor="p-end">End date</label>
            <input id="p-end" type="date" className="input" aria-invalid={!!errors.endDate} {...register('endDate')} />
            {err('endDate')}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-priority">Priority</label>
            <select id="p-priority" className="select" {...register('priority')}>
              {optionsOf(PRIORITY).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="p-status">Status</label>
            <select id="p-status" className="select" {...register('status')}>
              {optionsOf(PROJECT_STATUS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>

        <div className="field">
          <span style={{ fontSize: 13, fontWeight: 600 }}>Team members ({memberIds.length})</span>
          {selectableUsers.length === 0 ? (
            <span className="hint">No active employees to assign.</span>
          ) : (
            <div className="chip-select" role="group" aria-label="Team members">
              {selectableUsers.map((u) => {
                const checked = memberIds.includes(u.id);
                return (
                  <label key={u.id} className={checked ? 'checked' : ''}>
                    <input type="checkbox" checked={checked} onChange={() => toggleMember(u.id)} />
                    {u.name}
                    {u.department?.name && <span className="muted" style={{ fontSize: 11 }}>{u.department.name}</span>}
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="field">
          <label htmlFor="p-desc">Description</label>
          <textarea id="p-desc" className="textarea" {...register('description')} />
        </div>

        <div className="field">
          <label htmlFor="p-notes">Notes</label>
          <textarea id="p-notes" className="textarea" style={{ minHeight: 60 }} {...register('notes')} />
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="p-code">Project code</label>
          <input id="p-code" className="input" {...register('projectCode')} />
          {!isEdit && <span className="hint">Leave blank to generate one automatically.</span>}
          {err('projectCode')}
        </div>
      </form>
    </Modal>
  );
}
