import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import clientsApi from '../services/clientsApi';
import { apiErrorMessage } from '../services/api';
import { CLIENT_STATUS, optionsOf } from '../constants/labels';
import { toDateInput } from '../utils/format';
import Modal from './Modal';

const schema = z.object({
  name: z.string().trim().min(2, 'Client name must be at least 2 characters').max(150),
  clientCode: z.string().trim().max(20).optional(),
  contactPerson: z.string().trim().max(100).optional(),
  email: z
    .string()
    .trim()
    .max(150)
    .refine((v) => !v || z.string().email().safeParse(v).success, 'Enter a valid email address')
    .optional(),
  phone: z.string().trim().max(20).regex(/^[0-9+()\s-]*$/, 'Digits and + ( ) - only').optional(),
  address: z.string().trim().max(2000).optional(),
  startDate: z.string().optional(),
  status: z.enum(['active', 'inactive', 'on_hold', 'completed']),
  notes: z.string().trim().max(5000).optional(),
});

export default function ClientForm({ client, onClose, onSaved }) {
  const isEdit = !!client;
  const [serverError, setServerError] = useState(null);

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
    try {
      const saved = isEdit
        ? await clientsApi.update(client.id, values)
        : await clientsApi.create(values);
      onSaved(saved, isEdit ? `${saved.name} updated.` : `${saved.name} created.`);
    } catch (err) {
      setServerError(apiErrorMessage(err, 'Could not save the client'));
    }
  }

  const err = (name) => errors[name] && <span className="field-error">{errors[name].message}</span>;

  return (
    <Modal
      title={isEdit ? `Edit ${client.name}` : 'New client'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="submit" form="client-form" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : isEdit ? 'Save changes' : 'Create client'}
          </button>
        </>
      }
    >
      {serverError && (
        <div className="alert alert-error" role="alert">
          {serverError}
        </div>
      )}

      <form id="client-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="field">
          <label htmlFor="c-name">Client name *</label>
          <input id="c-name" className="input" aria-invalid={!!errors.name} {...register('name')} />
          {err('name')}
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="c-contact">Contact person</label>
            <input id="c-contact" className="input" {...register('contactPerson')} />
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
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="c-phone">Phone</label>
            <input id="c-phone" className="input" aria-invalid={!!errors.phone} {...register('phone')} />
            {err('phone')}
          </div>
          <div className="field">
            <label htmlFor="c-email">Email</label>
            <input id="c-email" type="email" className="input" aria-invalid={!!errors.email} {...register('email')} />
            {err('email')}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="c-start">Start date</label>
            <input id="c-start" type="date" className="input" {...register('startDate')} />
          </div>
          <div className="field">
            <label htmlFor="c-code">Client code</label>
            <input id="c-code" className="input" {...register('clientCode')} />
            {!isEdit && <span className="hint">Leave blank to generate one automatically.</span>}
            {err('clientCode')}
          </div>
        </div>

        <div className="field">
          <label htmlFor="c-address">Address</label>
          <textarea id="c-address" className="textarea" style={{ minHeight: 60 }} {...register('address')} />
        </div>

        <div className="field">
          <label htmlFor="c-notes">Notes</label>
          <textarea id="c-notes" className="textarea" {...register('notes')} />
          {err('notes')}
        </div>
      </form>
    </Modal>
  );
}
