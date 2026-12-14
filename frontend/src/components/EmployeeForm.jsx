import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import usersApi from '../services/usersApi';
import { apiErrorMessage } from '../services/api';
import Modal from './Modal';

const base = {
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(50)
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      'Letters, numbers, dots, underscores and hyphens only'
    ),
  email: z.string().trim().email('Enter a valid email address').max(150),
  mobile: z
    .string()
    .trim()
    .max(20)
    .regex(/^[0-9+()\s-]*$/, 'Digits and + ( ) - only')
    .optional(),
  designation: z.string().trim().max(100).optional(),
  employeeCode: z.string().trim().max(20).optional(),
  profileImage: z
    .string()
    .trim()
    .max(255)
    .refine(
      (v) => !v || /^https?:\/\//i.test(v) || v.startsWith('/'),
      'Must be an http(s) URL or a path starting with /'
    )
    .optional(),
  joiningDate: z.string().optional(),
  roleId: z.string().min(1, 'Select a role'),
  departmentId: z.string().optional(),
  status: z.enum(['active', 'inactive']),
};

const editSchema = z.object(base);
const createSchema = z.object({
  ...base,
  username: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

/** `YYYY-MM-DD` for <input type="date">, from the API's ISO timestamp. */
function toDateInput(value) {
  return value ? String(value).slice(0, 10) : '';
}

export default function EmployeeForm({
  employee,
  departments,
  roles,
  onClose,
  onSaved,
}) {
  const isEdit = !!employee;
  const [serverError, setServerError] = useState(null);
  const [credentialLink, setCredentialLink] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(isEdit ? editSchema : createSchema),
    defaultValues: {
      name: employee?.name ?? '',
      username: employee?.username ?? '',
      email: employee?.email ?? '',
      mobile: employee?.mobile ?? '',
      designation: employee?.designation ?? '',
      employeeCode: employee?.employeeCode ?? '',
      profileImage: employee?.profileImage ?? '',
      joiningDate: toDateInput(employee?.joiningDate),
      roleId: employee ? String(employee.role.id) : '',
      departmentId: employee?.department ? String(employee.department.id) : '',
      status: employee?.status ?? 'active',
    },
  });

  async function onSubmit(values) {
    setServerError(null);

    const payload = {
      ...values,
      roleId: Number(values.roleId),
      // '' from the "no department" option means explicitly unassigned.
      departmentId: values.departmentId ? Number(values.departmentId) : null,
    };

    try {
      if (isEdit) {
        await usersApi.update(employee.id, payload);
        onSaved(`${payload.name} updated.`);
      } else {
        const invitation = await usersApi.create({
          name: payload.name,
          email: payload.email,
          roleId: payload.roleId,
          departmentId: payload.departmentId,
          designation: payload.designation,
          employeeCode: payload.employeeCode,
        });
        setCredentialLink(
          `${window.location.origin}/credential-setup?purpose=invitation&token=${encodeURIComponent(invitation.setupToken)}`
        );
      }
    } catch (err) {
      setServerError(apiErrorMessage(err, 'Could not save the employee'));
    }
  }

  const field = (
    id,
    label,
    inputProps = {},
    { required = false, hint = null } = {}
  ) => (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required ? ' *' : ''}
      </label>
      <input
        id={id}
        className="input"
        aria-invalid={!!errors[id]}
        {...inputProps}
      />
      {hint && <span className="hint">{hint}</span>}
      {errors[id] && <span className="field-error">{errors[id].message}</span>}
    </div>
  );

  return (
    <Modal
      title={isEdit ? `Edit ${employee.name}` : 'New employee'}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn"
            onClick={() =>
              credentialLink
                ? onSaved(`${employee?.name || 'Employee'} invitation created.`)
                : onClose()
            }
            disabled={isSubmitting}
          >
            {credentialLink ? 'Done' : 'Cancel'}
          </button>
          <button
            type="submit"
            form="employee-form"
            className="btn btn-primary"
            disabled={isSubmitting || !!credentialLink}
          >
            {isSubmitting
              ? 'Saving…'
              : credentialLink
                ? 'Invitation created'
                : isEdit
                  ? 'Save changes'
                  : 'Create invitation'}
          </button>
        </>
      }
    >
      {credentialLink && (
        <div className="alert alert-success" role="status">
          <p>
            Share this one-time setup link with the employee. It expires in 7
            days.
          </p>
          <input
            className="input"
            readOnly
            value={credentialLink}
            aria-label="Employee setup link"
          />
          <button
            type="button"
            className="btn"
            onClick={() => navigator.clipboard.writeText(credentialLink)}
          >
            Copy setup link
          </button>
        </div>
      )}
      {serverError && (
        <div className="alert alert-error" role="alert">
          {serverError}
        </div>
      )}

      <form id="employee-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        {field('name', 'Full name', register('name'), { required: true })}

        <div className="grid-2">
          {isEdit &&
            field('username', 'Username', {
              readOnly: true,
              ...register('username'),
            })}
          {field(
            'email',
            'Email',
            { type: 'email', ...register('email') },
            { required: true }
          )}
        </div>

        <div className="grid-2">
          {field('mobile', 'Mobile', register('mobile'))}
          {field('designation', 'Designation', register('designation'))}
        </div>

        {!isEdit && (
          <p className="hint">
            The employee will receive a single-use password setup link after you
            create the invitation.
          </p>
        )}

        <div className="grid-2">
          <div className="field">
            <label htmlFor="roleId">Role *</label>
            <select
              id="roleId"
              className="select"
              aria-invalid={!!errors.roleId}
              {...register('roleId')}
            >
              <option value="">Select a role…</option>
              {roles
                .filter((r) => isEdit || r.name !== 'admin')
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
            {errors.roleId && (
              <span className="field-error">{errors.roleId.message}</span>
            )}
          </div>

          <div className="field">
            <label htmlFor="departmentId">Department</label>
            <select
              id="departmentId"
              className="select"
              {...register('departmentId')}
            >
              <option value="">— Unassigned —</option>
              {employee?.department &&
                !departments.some(
                  (department) =>
                    String(department.id) === String(employee.department.id)
                ) && (
                  <option value={employee.department.id}>
                    {employee.department.name} (historical; review assignment)
                  </option>
                )}
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          {field('joiningDate', 'Joining date', {
            type: 'date',
            ...register('joiningDate'),
          })}
          {field('employeeCode', 'Employee code', register('employeeCode'), {
            hint: isEdit ? null : 'Leave blank to generate one automatically.',
          })}
        </div>

        {field('profileImage', 'Profile image URL', register('profileImage'), {
          hint: 'Paste an image URL — file upload is not available yet.',
        })}

        {isEdit && (
          <div className="field">
            <label>Account status</label>
            <p>
              <strong>{employee.status}</strong>
            </p>
          </div>
        )}
      </form>
    </Modal>
  );
}
