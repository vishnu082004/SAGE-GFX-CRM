import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import clientsApi from '../services/clientsApi';
import { apiErrorMessage } from '../services/api';
import { CLIENT_STATUS, optionsOf } from '../constants/labels';
import { toDateInput } from '../utils/format';
import Modal from './Modal';

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Client name must be at least 2 characters')
    .max(150),
  clientCode: z.string().trim().max(20).optional(),
  contactPerson: z
    .string()
    .trim()
    .min(2, 'Primary contact must be at least 2 characters')
    .max(100),
  email: z
    .string()
    .trim()
    .max(150)
    .refine(
      (v) => !v || z.string().email().safeParse(v).success,
      'Enter a valid email address'
    )
    .optional(),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[0-9+()\s-]*$/, 'Digits and + ( ) - only')
    .optional(),
  address: z.string().trim().max(2000).optional(),
  startDate: z.string().optional(),
  status: z.enum(['active', 'inactive', 'on_hold', 'completed']),
  notes: z.string().trim().max(5000).optional(),
});

export default function ClientForm({ client, onClose, onSaved }) {
  const isEdit = !!client;
  const [serverError, setServerError] = useState(null);
  const [services, setServices] = useState([]);
  const [serviceIds, setServiceIds] = useState(
    client?.services?.map((service) => service.id) || []
  );
  const [editors, setEditors] = useState([]);
  const [editorIds, setEditorIds] = useState([]);
  const [editorAssignmentsLoading, setEditorAssignmentsLoading] =
    useState(true);
  const [editorAssignmentsError, setEditorAssignmentsError] = useState(false);

  useEffect(() => {
    clientsApi
      .services()
      .then(setServices)
      .catch((err) =>
        setServerError(apiErrorMessage(err, 'Could not load client services'))
      );
  }, []);

  useEffect(() => {
    let active = true;
    setEditorAssignmentsLoading(true);
    Promise.all([
      clientsApi.editorOptions(),
      isEdit ? clientsApi.get(client.id) : Promise.resolve({ editorIds: [] }),
    ])
      .then(([options, details]) => {
        if (!active) return;
        setEditors(options);
        setEditorIds(details.editorIds || []);
      })
      .catch((err) => {
        if (active) {
          setEditorAssignmentsError(true);
          setServerError(
            apiErrorMessage(err, 'Could not load editor assignments')
          );
        }
      })
      .finally(() => {
        if (active) setEditorAssignmentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [client?.id, isEdit]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: client?.name ?? '',
      clientCode: client?.clientCode ?? '',
      contactPerson: client?.contactPerson ?? '',
      email: client?.email ?? '',
      phone: client?.phone ?? '',
      address: client?.address ?? '',
      startDate: toDateInput(client?.startDate),
      status: client?.status ?? 'active',
      notes: client?.notes ?? '',
    },
  });

  async function onSubmit(values) {
    setServerError(null);
    if (serviceIds.length === 0) {
      setServerError('Select at least one wanted service.');
      return;
    }
    try {
      const payload = { ...values, serviceIds, editorIds };
      const saved = isEdit
        ? await clientsApi.update(client.id, payload)
        : await clientsApi.create(payload);
      onSaved(
        saved,
        isEdit ? `${saved.name} updated.` : `${saved.name} created.`
      );
    } catch (err) {
      setServerError(apiErrorMessage(err, 'Could not save the client'));
    }
  }

  const err = (name) =>
    errors[name] && <span className="field-error">{errors[name].message}</span>;

  return (
    <Modal
      title={isEdit ? `Edit ${client.name}` : 'Add New Client'}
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
            form="client-form"
            className="btn btn-primary"
            disabled={
              isSubmitting || editorAssignmentsLoading || editorAssignmentsError
            }
          >
            {isSubmitting
              ? 'Saving…'
              : isEdit
                ? 'Save changes'
                : 'Create client'}
          </button>
        </>
      }
    >
      {serverError && (
        <div className="alert alert-error" role="alert">
          {serverError}
        </div>
      )}

      {!isEdit && (
        <p className="reference-form-subtitle">
          Select 1, 2, 3, or all agency services required by this client
        </p>
      )}

      <form id="client-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="c-name">Client / Brand Name *</label>
            <input
              id="c-name"
              className="input"
              aria-invalid={!!errors.name}
              {...register('name')}
            />
            {err('name')}
          </div>
          <div className="field">
            <label htmlFor="c-email">Email</label>
            <input
              id="c-email"
              type="email"
              className="input"
              aria-invalid={!!errors.email}
              placeholder="name@company.com"
              {...register('email')}
            />
            {err('email')}
          </div>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="c-contact">Primary Contact *</label>
            <input
              id="c-contact"
              className="input"
              {...register('contactPerson')}
            />
            {err('contactPerson')}
          </div>
          <div className="field">
            <label htmlFor="c-status">Status</label>
            <select id="c-status" className="select" {...register('status')}>
              {optionsOf(CLIENT_STATUS).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="c-phone">Phone</label>
            <input
              id="c-phone"
              className="input"
              placeholder="+91 98400 00000"
              aria-invalid={!!errors.phone}
              {...register('phone')}
            />
            {err('phone')}
          </div>
        </div>

        <fieldset className="field client-service-picker">
          <legend>
            Wanted Services{' '}
            <span className="muted">
              {serviceIds.length} of {services.length} selected
            </span>
          </legend>
          {services.length === 0 ? (
            <p className="muted">No services are configured yet.</p>
          ) : (
            <div className="client-service-options">
              {services.map((service) => (
                <label key={service.id} className="client-service-option">
                  <input
                    type="checkbox"
                    checked={serviceIds.includes(service.id)}
                    onChange={(event) =>
                      setServiceIds((current) =>
                        event.target.checked
                          ? [...current, service.id]
                          : current.filter((id) => id !== service.id)
                      )
                    }
                  />
                  <span>{service.name}</span>
                  {service.department && (
                    <small className="muted">{service.department}</small>
                  )}
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <fieldset
          className="field client-editor-picker"
          disabled={editorAssignmentsLoading || isSubmitting}
        >
          <legend>
            Video Editor Assignment{' '}
            <span className="muted">{editorIds.length} selected</span>
          </legend>
          {editorAssignmentsLoading ? (
            <p className="muted">Loading eligible editors…</p>
          ) : editors.length === 0 ? (
            <p className="muted">
              No employees in Video Editing or Video &amp; Reel Editing are
              available.
            </p>
          ) : (
            <div className="client-editor-options">
              {editors.map((editor) => (
                <label key={editor.id} className="client-editor-option">
                  <input
                    type="checkbox"
                    checked={editorIds.includes(editor.id)}
                    onChange={(event) =>
                      setEditorIds((current) =>
                        event.target.checked
                          ? [...current, editor.id]
                          : current.filter((id) => id !== editor.id)
                      )
                    }
                  />
                  <span>
                    <strong>{editor.name}</strong>
                    <small>
                      {editor.department}
                      {editor.status !== 'active' ? ` · ${editor.status}` : ''}
                    </small>
                  </span>
                  {editorIds.includes(editor.id) && (
                    <span className="client-editor-selected">Assigned</span>
                  )}
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <div className="field">
          <label htmlFor="c-notes">Account Notes</label>
          <textarea
            id="c-notes"
            className="textarea"
            placeholder="Campaign goals, onboarding deliverables…"
            {...register('notes')}
          />
          {err('notes')}
        </div>

        <details className="reference-form-advanced">
          <summary>Additional client details</summary>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="c-start">Start date</label>
              <input
                id="c-start"
                type="date"
                className="input"
                {...register('startDate')}
              />
            </div>
            <div className="field">
              <label htmlFor="c-code">Client code</label>
              <input
                id="c-code"
                className="input"
                {...register('clientCode')}
              />
              {!isEdit && (
                <span className="hint">
                  Leave blank to generate one automatically.
                </span>
              )}
              {err('clientCode')}
            </div>
          </div>

          <div className="field">
            <label htmlFor="c-address">Address</label>
            <textarea
              id="c-address"
              className="textarea"
              style={{ minHeight: 60 }}
              {...register('address')}
            />
          </div>
        </details>
      </form>
    </Modal>
  );
}
