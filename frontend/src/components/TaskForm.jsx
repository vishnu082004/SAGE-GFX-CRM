import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import tasksApi from '../services/tasksApi';
import clientsApi from '../services/clientsApi';
import projectsApi from '../services/projectsApi';
import departmentsApi from '../services/departmentsApi';
import usersApi from '../services/usersApi';
import { apiErrorMessage } from '../services/api';
import { TASK_STATUS, PRIORITY, optionsOf } from '../constants/labels';
import { toDateInput, toTimeInput } from '../utils/format';
import Modal from './Modal';
import useAuth from '../hooks/useAuth';

const schema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Task title must be at least 2 characters')
      .max(200),
    clientId: z.string().optional(),
    projectId: z.string().optional(),
    departmentId: z.string().optional(),
    assigneeId: z.string().optional(),
    startDate: z.string().optional(),
    dueDate: z.string().optional(),
    dueTime: z.string().optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']),
    status: z.enum(Object.keys(TASK_STATUS)),
    description: z.string().trim().max(10000).optional(),
    notes: z.string().trim().max(10000).optional(),
    taskCode: z.string().trim().max(20).optional(),
  })
  .refine((v) => !v.startDate || !v.dueDate || v.dueDate >= v.startDate, {
    message: 'Due date cannot be before the start date',
    path: ['dueDate'],
  });

const idOrNull = (v) => (v ? Number(v) : null);
const str = (v) => (v === null || v === undefined ? '' : String(v));

/** Admin create/edit form. Employees never see this; they get status + notes on the detail page. */
export default function TaskForm({ task, defaults = {}, onClose, onSaved }) {
  const isEdit = !!task;
  const { user, hasRole } = useAuth();
  const [serverError, setServerError] = useState(null);
  const [options, setOptions] = useState({
    clients: [],
    projects: [],
    departments: [],
    users: [],
  });
  const [optionsError, setOptionsError] = useState(null);

  useEffect(() => {
    Promise.all([
      clientsApi.options(),
      projectsApi.options(),
      departmentsApi.list(),
      usersApi.options(),
    ])
      .then(([clients, projects, departments, users]) =>
        setOptions({ clients, projects, departments, users })
      )
      .catch((err) =>
        setOptionsError(apiErrorMessage(err, 'Could not load form options'))
      );
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      title: task?.title ?? '',
      clientId: str(task?.client?.id ?? defaults.clientId),
      projectId: str(task?.project?.id ?? defaults.projectId),
      departmentId: str(
        task?.department?.id ??
          defaults.departmentId ??
          (hasRole('department_manager') ? user?.department?.id : '')
      ),
      assigneeId: str(task?.assignee?.id ?? defaults.assigneeId),
      startDate: toDateInput(task?.startDate),
      dueDate: toDateInput(task?.dueDate),
      dueTime: toTimeInput(task?.dueTime),
      priority: task?.priority ?? 'medium',
      status: task?.status ?? 'to_do',
      description: task?.description ?? '',
      notes: task?.notes ?? '',
      taskCode: task?.taskCode ?? '',
    },
  });

  const clientId = watch('clientId');
  const projectId = watch('projectId');

  // A task's client follows its project: picking a project sets the client, and
  // the project list narrows to the chosen client.
  useEffect(() => {
    if (!projectId) return;
    const project = options.projects.find((p) => String(p.id) === projectId);
    if (project && String(project.clientId) !== clientId) {
      setValue('clientId', String(project.clientId));
    }
  }, [projectId, options.projects, clientId, setValue]);

  const visibleProjects = clientId
    ? options.projects.filter((p) => String(p.clientId) === clientId)
    : options.projects;
  const isSmmUser =
    (user?.department?.name || '').trim().toLowerCase() === 'smm';
  const visibleDepartments = hasRole('admin')
    ? options.departments
    : isSmmUser
      ? options.departments.filter((d) =>
          ['smm', 'video editing', 'videography'].includes(d.name.toLowerCase())
        )
      : options.departments.filter(
          (department) => department.id === user?.department?.id
        );

  function onClientChange(e) {
    const next = e.target.value;
    setValue('clientId', next);
    const project = options.projects.find((p) => String(p.id) === projectId);
    if (project && String(project.clientId) !== next) setValue('projectId', '');
  }

  // An inactive current assignee is not in the active-user options but must
  // still show, or opening the form would appear to unassign them.
  const users =
    task?.assignee && !options.users.some((u) => u.id === task.assignee.id)
      ? [
          ...options.users,
          { ...task.assignee, name: `${task.assignee.name} (inactive)` },
        ]
      : options.users;

  async function onSubmit(values) {
    setServerError(null);
    const editableValues = { ...values };
    delete editableValues.status;
    const payload = {
      ...editableValues,
      ...(isEdit ? {} : { status: 'to_do' }),
      clientId: idOrNull(editableValues.clientId),
      projectId: idOrNull(editableValues.projectId),
      departmentId: idOrNull(editableValues.departmentId),
      assigneeId: idOrNull(editableValues.assigneeId),
    };
    try {
      const saved = isEdit
        ? await tasksApi.update(task.id, payload)
        : await tasksApi.create(payload);
      onSaved(
        saved,
        isEdit ? `${saved.title} updated.` : `${saved.title} created.`
      );
    } catch (err) {
      setServerError(apiErrorMessage(err, 'Could not save the task'));
    }
  }

  const err = (name) =>
    errors[name] && <span className="field-error">{errors[name].message}</span>;
  const select = (id, label, name, items, empty, extra = {}) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="select" {...register(name)} {...extra}>
        <option value="">{empty}</option>
        {items.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      {err(name)}
    </div>
  );

  return (
    <Modal
      title={isEdit ? `Edit ${task.title}` : 'Create & Assign Task'}
      onClose={onClose}
      width={640}
      className="reference-form-modal"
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
            form="task-form"
            className="btn btn-primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving…' : isEdit ? 'Save changes' : 'Create task'}
          </button>
        </>
      }
    >
      {(serverError || optionsError) && (
        <div className="alert alert-error" role="alert">
          {serverError || optionsError}
        </div>
      )}

      <form id="task-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="field">
          <label htmlFor="t-title">Task Title *</label>
          <input
            id="t-title"
            className="input"
            aria-invalid={!!errors.title}
            {...register('title')}
          />
          {err('title')}
        </div>

        <div className="grid-2">
          {select(
            't-project',
            'Project',
            'projectId',
            visibleProjects,
            '— No project —'
          )}
          {select(
            't-dept',
            'Department',
            'departmentId',
            visibleDepartments,
            '— None —'
          )}
        </div>

        <div className="grid-2">
          {select(
            't-assignee',
            'Assignee',
            'assigneeId',
            users,
            '— Unassigned —'
          )}
          <div className="field">
            <label htmlFor="t-priority">Priority</label>
            <select
              id="t-priority"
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
        </div>

        <div className="field">
          <label htmlFor="t-due">Due Date</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id="t-due"
              type="date"
              className="input"
              aria-invalid={!!errors.dueDate}
              {...register('dueDate')}
            />
            <input
              type="time"
              className="input"
              style={{ maxWidth: 120 }}
              aria-label="Due time"
              {...register('dueTime')}
            />
          </div>
          {err('dueDate')}
        </div>

        <div className="field">
          <label htmlFor="t-desc">Description</label>
          <textarea
            id="t-desc"
            className="textarea"
            {...register('description')}
          />
        </div>

        <details className="reference-form-advanced">
          <summary>More details</summary>
          {select(
            't-client',
            'Client',
            'clientId',
            options.clients,
            '— No client —',
            { onChange: onClientChange }
          )}
          <div className="grid-2">
            <label className="field" htmlFor="t-start">
              Start Date
              <input
                id="t-start"
                type="date"
                className="input"
                {...register('startDate')}
              />
            </label>
            <div className="field">
              <label>Status workflow</label>
              <span className="hint">
                New tasks start in To Do. The assigned employee updates status
                during execution.
              </span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="t-notes">Notes</label>
            <textarea
              id="t-notes"
              className="textarea"
              {...register('notes')}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="t-code">Task code</label>
            <input id="t-code" className="input" {...register('taskCode')} />
            {!isEdit && (
              <span className="hint">
                Leave blank to generate one automatically.
              </span>
            )}
            {err('taskCode')}
          </div>
        </details>
      </form>
    </Modal>
  );
}
