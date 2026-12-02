import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import contentApi from '../../services/contentApi';
import { apiErrorMessage } from '../../services/api';
import Modal from '../Modal';
import ProductionDeadlinePreview from './ProductionDeadlinePreview';
import { CONTENT_CALENDAR_DEPARTMENTS, canonicalDepartmentName } from '../../constants/contentDepartments';
import useAuth from '../../hooks/useAuth';

const PLATFORMS = ['Instagram', 'Facebook', 'LinkedIn', 'YouTube', 'X', 'Pinterest', 'Google Business'];
const TYPES = ['Post', 'Carousel', 'Reel', 'Story', 'Video', 'Blog', 'Ad'];

const fields = {
    contentDate: z.string().min(1, 'Choose a date'),
    clientId: z.string().min(1, 'Choose a client'),
    department: z.enum(CONTENT_CALENDAR_DEPARTMENTS).optional(),
    platform: z.string().trim().min(1, 'Choose a platform').max(50),
    contentType: z.string().trim().max(50).optional(),
    topic: z.string().trim().min(2, 'Topic must be at least 2 characters').max(200),
    description: z.string().trim().max(10000).optional(),
    caption: z.string().trim().max(5000).optional(),
    notes: z.string().trim().max(5000).optional(),
    startDate: z.string().optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']),
    assetLink: z.string().url().or(z.literal('')).optional(),
    draftLink: z.string().url().or(z.literal('')).optional(),
    finalDeliveryLink: z.string().url().or(z.literal('')).optional(),
    publishedUrl: z.string().url().or(z.literal('')).optional(),
    assignedToId: z.string().optional(),
    finalDeadline: z.string().optional(),
  };
const createSchema = z.object({ ...fields, department: z.enum(CONTENT_CALENDAR_DEPARTMENTS, { required_error: 'Choose a department' }) });
const editSchema = z.object({
  ...fields,
  department: z.preprocess((value) => (value === '' ? null : value), z.enum(CONTENT_CALENDAR_DEPARTMENTS).nullable().optional()),
});

/**
 * Create / edit a content item's planning fields. Workflow fields (stage,
 * approval, designer) are changed through workflow actions, not here.
 * The item's hidden ID is used only for the update call.
 */
export default function ContentForm({ item, options, defaultDate, onClose, onSaved }) {
  const isEdit = !!item;
  const { user, role } = useAuth();
  const departmentOptions = String(role || '').toLowerCase() === 'admin' || canonicalDepartmentName(user?.department?.name) === 'SMM'
    ? CONTENT_CALENDAR_DEPARTMENTS
    : [canonicalDepartmentName(user?.department?.name)].filter((name) => CONTENT_CALENDAR_DEPARTMENTS.includes(name));
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(isEdit ? editSchema : createSchema),
    defaultValues: {
      contentDate: item?.contentDate ?? defaultDate ?? '',
      clientId: item?.client ? String(item.client.id) : '',
      department: canonicalDepartmentName(item?.department) ?? '',
      platform: item?.platform ?? '',
      contentType: item?.contentType ?? '',
      topic: item?.topic ?? '',
      description: item?.description ?? '',
      caption: item?.caption ?? '',
      notes: item?.notes ?? '',
      startDate: item?.startDate ?? '',
      priority: item?.priority ?? 'medium',
      assetLink: item?.assetLink ?? '',
      draftLink: item?.draftLink ?? '',
      finalDeliveryLink: item?.finalDeliveryLink ?? '',
      publishedUrl: item?.publishedUrl ?? '',
      assignedToId: item?.assignedTo ? String(item.assignedTo.id) : '',
      finalDeadline: item?.finalDeadline ?? item?.dueDate ?? '',
    },
  });
  const finalDeadline = watch('finalDeadline');

  async function onSubmit(values) {
    setServerError(null);
    const payload = {
      ...values,
      clientId: Number(values.clientId),
      assignedToId: values.assignedToId ? Number(values.assignedToId) : null,
      dueDate: values.finalDeadline || null,
    };
    try {
      const saved = isEdit ? await contentApi.update(item.id, payload) : await contentApi.create(payload);
      onSaved(saved, isEdit ? 'Content updated.' : 'Content added to the calendar.');
    } catch (err) {
      setServerError(apiErrorMessage(err, 'Could not save the content'));
    }
  }

  const err = (name) => errors[name] && <span className="field-error">{errors[name].message}</span>;

  return (
    <Modal
      title={isEdit ? 'Edit content' : 'New content'}
      onClose={onClose}
      width={620}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={isSubmitting}>Cancel</button>
          <button type="submit" form="content-form" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : isEdit ? 'Save changes' : 'Add to calendar'}
          </button>
        </>
      }
    >
      {serverError && <div className="alert alert-error" role="alert">{serverError}</div>}

      <form id="content-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="cf-date">Content date *</label>
            <input id="cf-date" type="date" className="input" aria-invalid={!!errors.contentDate} {...register('contentDate')} />
            {err('contentDate')}
          </div>
          <div className="field">
            <label htmlFor="cf-client">Client *</label>
            <select id="cf-client" className="select" aria-invalid={!!errors.clientId} {...register('clientId')}>
              <option value="">Select a client…</option>
              {options.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {err('clientId')}
          </div>
        </div>

        <div className="field">
          <label htmlFor="cf-department">Department{isEdit ? '' : ' *'}</label>
          <select id="cf-department" className="select" aria-invalid={!!errors.department} {...register('department')}>
            <option value="">{isEdit ? 'Unassigned' : 'Select a department…'}</option>
            {departmentOptions.map((department) => <option key={department} value={department}>{department}</option>)}
          </select>
          {err('department')}
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="cf-platform">Platform *</label>
            <input id="cf-platform" className="input" list="cf-platforms" aria-invalid={!!errors.platform} {...register('platform')} />
            <datalist id="cf-platforms">{PLATFORMS.map((p) => <option key={p} value={p} />)}</datalist>
            {err('platform')}
          </div>
          <div className="field">
            <label htmlFor="cf-type">Content type</label>
            <input id="cf-type" className="input" list="cf-types" {...register('contentType')} />
            <datalist id="cf-types">{TYPES.map((t) => <option key={t} value={t} />)}</datalist>
          </div>
        </div>

        <div className="field">
          <label htmlFor="cf-topic">Topic *</label>
          <input id="cf-topic" className="input" aria-invalid={!!errors.topic} {...register('topic')} />
          {err('topic')}
        </div>

        <div className="field">
          <label htmlFor="cf-caption">Caption</label>
          <textarea id="cf-caption" className="textarea" {...register('caption')} />
        </div>

      <div className="field">
        <label htmlFor="cf-description">Content description</label>
        <textarea id="cf-description" className="textarea" {...register('description')} />
      </div>

      <div className="grid-2">
        <div className="field"><label htmlFor="cf-start">Start date</label><input id="cf-start" type="date" className="input" {...register('startDate')} /></div>
        <div className="field"><label htmlFor="cf-priority">Priority</label><select id="cf-priority" className="select" {...register('priority')}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option></select></div>
      </div>

      <div className="grid-2">
        <div className="field"><label htmlFor="cf-assets">Asset link</label><input id="cf-assets" type="url" className="input" {...register('assetLink')} /></div>
        <div className="field"><label htmlFor="cf-draft-link">Draft link</label><input id="cf-draft-link" type="url" className="input" {...register('draftLink')} /></div>
        <div className="field"><label htmlFor="cf-final-link">Final delivery link</label><input id="cf-final-link" type="url" className="input" {...register('finalDeliveryLink')} /></div>
        <div className="field"><label htmlFor="cf-published-url">Published URL</label><input id="cf-published-url" type="url" className="input" {...register('publishedUrl')} /></div>
      </div>

        <div className="field">
          <label htmlFor="cf-final">Final deadline</label>
          <input id="cf-final" type="date" className="input" style={{ maxWidth: 220 }} {...register('finalDeadline')} />
          {/* The production deadline is derived, never typed in. */}
          <ProductionDeadlinePreview
            finalDeadline={finalDeadline}
            emptyText="Required before production can be assigned. Production is due 2 days before it."
          />
        </div>

        <div className="field">
          <label htmlFor="cf-owner">Assigned employee</label>
          <select id="cf-owner" className="select" {...register('assignedToId')}>
            <option value="">{isEdit ? '— Keep current —' : 'Me'}</option>
            {options.people.map((p) => (
              <option key={p.id} value={p.id}>{p.name}{p.department ? ` (${p.department})` : ''}</option>
            ))}
          </select>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="cf-notes">Internal notes</label>
          <textarea id="cf-notes" className="textarea" style={{ minHeight: 60 }} {...register('notes')} />
        </div>
      </form>
    </Modal>
  );
}
