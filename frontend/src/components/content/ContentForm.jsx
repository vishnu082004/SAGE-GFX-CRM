import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import contentApi from '../../services/contentApi';
import contentApprovalApi from '../../services/contentApprovalApi';
import { apiErrorMessage } from '../../services/api';
import { safeHttpUrl } from '../../utils/format';
import Modal from '../Modal';
import ProductionDeadlinePreview from './ProductionDeadlinePreview';
import {
  CONTENT_CALENDAR_DEPARTMENTS,
  canonicalDepartmentName,
} from '../../constants/contentDepartments';
import useAuth from '../../hooks/useAuth';

const PLATFORMS = [
  'Instagram',
  'Facebook',
  'LinkedIn',
  'YouTube',
  'X',
  'Pinterest',
  'Google Business',
];
const TYPES = [
  'Post',
  'Carousel',
  'Reel',
  'Short',
  'Story',
  'Video',
  'Static Graphic',
  'Article',
  'Blog',
  'Ad',
];
const PRODUCTION_STATUSES = [
  'planning',
  'in_production',
  'smm_review',
  'revision_requested',
  'approved',
  'completed',
  'published',
  'cancelled',
];
const PUBLISHING_STATUSES = [
  'not_scheduled',
  'scheduled',
  'publishing_failed',
  'published',
  'cancelled',
];

const fields = {
  contentDate: z.string().min(1, 'Choose a date'),
  clientId: z.string().min(1, 'Choose a client'),
  department: z.enum(CONTENT_CALENDAR_DEPARTMENTS).optional(),
  platform: z.string().trim().min(1, 'Choose a platform').max(50),
  contentType: z.string().trim().max(50).optional(),
  campaign: z.string().trim().max(150).optional(),
  topic: z
    .string()
    .trim()
    .min(2, 'Title must be at least 2 characters')
    .max(200),
  description: z.string().trim().max(10000).optional(),
  caption: z.string().trim().max(5000).optional(),
  hashtags: z.string().trim().max(5000).optional(),
  keywords: z.string().trim().max(5000).optional(),
  callToAction: z.string().trim().max(255).optional(),
  productionInstructions: z.string().trim().max(10000).optional(),
  notes: z.string().trim().max(5000).optional(),
  startDate: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
  assetLink: z
    .string()
    .trim()
    .refine(
      (v) => !v || !!safeHttpUrl(v),
      'Enter a valid http:// or https:// URL'
    )
    .optional(),
  draftLink: z
    .string()
    .trim()
    .refine(
      (v) => !v || !!safeHttpUrl(v),
      'Enter a valid http:// or https:// URL'
    )
    .optional(),
  finalDeliveryLink: z
    .string()
    .trim()
    .refine(
      (v) => !v || !!safeHttpUrl(v),
      'Enter a valid http:// or https:// URL'
    )
    .optional(),
  publishedUrl: z
    .string()
    .trim()
    .refine(
      (v) => !v || !!safeHttpUrl(v),
      'Enter a valid http:// or https:// URL'
    )
    .optional(),
  assignedToId: z.string().optional(),
  designerId: z.string().optional(),
  internalReviewerId: z.string().optional(),
  finalDeadline: z.string().optional(),
  publishedDate: z.string().optional(),
  approvalDeadline: z.string().optional(),
  publishingStatus: z.enum(PUBLISHING_STATUSES),
  publishingTime: z.string().optional(),
  productionStatus: z.enum(PRODUCTION_STATUSES),
  internalApprovalRequired: z.boolean(),
  clientApprovalRequired: z.boolean(),
};
const createSchema = z.object({
  ...fields,
  department: z.enum(CONTENT_CALENDAR_DEPARTMENTS, {
    required_error: 'Choose a department',
  }),
});
const editSchema = z.object({
  ...fields,
  department: z.preprocess(
    (value) => (value === '' ? null : value),
    z.enum(CONTENT_CALENDAR_DEPARTMENTS).nullable().optional()
  ),
});
const optionId = (value) => (value ? String(value) : '');

export default function ContentForm({
  item,
  options,
  defaultDate,
  onClose,
  onSaved,
}) {
  const isEdit = !!item;
  const { user, role } = useAuth();
  const departmentOptions =
    String(role || '').toLowerCase() === 'admin' ||
    canonicalDepartmentName(user?.department?.name) === 'SMM'
      ? CONTENT_CALENDAR_DEPARTMENTS
      : [canonicalDepartmentName(user?.department?.name)].filter((name) =>
          CONTENT_CALENDAR_DEPARTMENTS.includes(name)
        );
  const [serverError, setServerError] = useState('');
  const [submitMode, setSubmitMode] = useState('draft');
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(isEdit ? editSchema : createSchema),
    defaultValues: {
      contentDate: item?.contentDate ?? defaultDate ?? '',
      clientId: optionId(item?.client?.id || item?.clientId),
      department: canonicalDepartmentName(item?.department) ?? '',
      platform: item?.platform ?? '',
      contentType: item?.contentType ?? '',
      campaign: item?.campaign ?? '',
      topic: item?.topic ?? '',
      description: item?.description ?? '',
      caption: item?.caption ?? '',
      hashtags: item?.hashtags ?? '',
      keywords: item?.keywords ?? '',
      callToAction: item?.callToAction ?? '',
      productionInstructions: item?.productionInstructions ?? '',
      notes: item?.notes ?? '',
      startDate: item?.startDate ?? '',
      priority: item?.priority ?? 'medium',
      assetLink: item?.assetLink ?? '',
      draftLink: item?.draftLink ?? '',
      finalDeliveryLink: item?.finalDeliveryLink ?? '',
      publishedUrl: item?.publishedUrl ?? '',
      assignedToId: optionId(item?.assignedTo?.id),
      designerId: optionId(item?.designer?.id),
      internalReviewerId: optionId(item?.internalReviewer?.id),
      finalDeadline: item?.finalDeadline ?? item?.dueDate ?? '',
      approvalDeadline: item?.approvalDeadline ?? '',
      publishedDate: item?.publishedDate ?? '',
      publishingStatus: item?.publishingStatus ?? 'not_scheduled',
      publishingTime: item?.publishingTime ?? '',
      productionStatus: item?.productionStatus ?? item?.status ?? 'planning',
      internalApprovalRequired: item?.internalApprovalRequired ?? false,
      clientApprovalRequired: item?.clientApprovalRequired ?? false,
    },
  });
  const finalDeadline = watch('finalDeadline');
  const selectedDepartment = watch('department');

  async function onSubmit(values) {
    setServerError('');
    const payload = {
      ...values,
      clientId: Number(values.clientId),
      assignedToId: values.assignedToId ? Number(values.assignedToId) : null,
      designerId: values.designerId ? Number(values.designerId) : null,
      internalReviewerId: values.internalReviewerId
        ? Number(values.internalReviewerId)
        : null,
      dueDate: values.finalDeadline || null,
      approvalDeadline: values.approvalDeadline || null,
      publishingTime: values.publishingTime || null,
      productionStatus:
        submitMode === 'send'
          ? 'smm_review'
          : submitMode === 'assign' &&
              values.assignedToId &&
              values.productionStatus === 'planning'
            ? 'in_production'
            : values.productionStatus,
    };
    try {
      const saved = isEdit
        ? await contentApi.update(item.id, payload)
        : await contentApi.create(payload);
      if (submitMode === 'send') {
        await contentApprovalApi.submit(saved.id, {
          submissionLink: saved.draftLink || saved.finalDeliveryLink || null,
          channel: 'other',
        });
        onSaved(saved, 'Content saved and sent to the client approval queue.');
      } else {
        onSaved(
          saved,
          submitMode === 'assign'
            ? 'Content saved and assigned.'
            : isEdit
              ? 'Content updated.'
              : 'Content saved as a draft.'
        );
      }
    } catch (error) {
      setServerError(
        apiErrorMessage(
          error,
          submitMode === 'send'
            ? 'Could not send content for approval'
            : 'Could not save the content'
        )
      );
    }
  }

  const fieldError = (name) =>
    errors[name] && <span className="field-error">{errors[name].message}</span>;
  const personOptions = options.people || [];
  const assigneeOptions = personOptions.filter(
    (person) => !selectedDepartment || person.department === selectedDepartment
  );
  const field = (label, id, control, error) => (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      {control}
      {error}
    </label>
  );

  return (
    <Modal
      title={isEdit ? 'Edit content' : 'Create content'}
      onClose={onClose}
      width={960}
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
            form="content-form"
            className="btn"
            disabled={isSubmitting}
            onClick={() => setSubmitMode('draft')}
          >
            {isSubmitting && submitMode === 'draft' ? 'Saving…' : 'Save Draft'}
          </button>
          <button
            type="submit"
            form="content-form"
            className="btn"
            disabled={isSubmitting}
            onClick={() => setSubmitMode('assign')}
          >
            {isSubmitting && submitMode === 'assign'
              ? 'Saving…'
              : 'Save & Assign'}
          </button>
          <button
            type="submit"
            form="content-form"
            className="btn btn-primary"
            disabled={isSubmitting}
            onClick={() => setSubmitMode('send')}
          >
            {isSubmitting && submitMode === 'send'
              ? 'Sending…'
              : 'Send for Approval'}
          </button>
        </>
      }
    >
      {serverError && (
        <div className="alert alert-error" role="alert">
          {serverError}
        </div>
      )}
      <form
        id="content-form"
        className="content-creation-form"
        onSubmit={handleSubmit(onSubmit)}
        noValidate
      >
        <section className="content-form-section">
          <h3>Basic information</h3>
          <div className="content-form-grid">
            {field(
              'Content title *',
              'cf-topic',
              <input id="cf-topic" className="input" {...register('topic')} />,
              fieldError('topic')
            )}
            {field(
              'Client *',
              'cf-client',
              <select
                id="cf-client"
                className="select"
                {...register('clientId')}
              >
                <option value="">Select client</option>
                {options.clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>,
              fieldError('clientId')
            )}
            {field(
              'Campaign',
              'cf-campaign',
              <input
                id="cf-campaign"
                className="input"
                list="content-campaigns"
                {...register('campaign')}
              />
            )}
            {field(
              'Content type',
              'cf-type',
              <input
                id="cf-type"
                className="input"
                list="cf-types"
                {...register('contentType')}
              />
            )}
            {field(
              'Platform',
              'cf-platform',
              <input
                id="cf-platform"
                className="input"
                list="cf-platforms"
                {...register('platform')}
              />,
              fieldError('platform')
            )}
            {field(
              'Content date *',
              'cf-date',
              <input
                id="cf-date"
                type="date"
                className="input"
                {...register('contentDate')}
              />,
              fieldError('contentDate')
            )}
            <datalist id="cf-platforms">
              {PLATFORMS.map((platform) => (
                <option key={platform} value={platform} />
              ))}
            </datalist>
            <datalist id="cf-types">
              {TYPES.map((type) => (
                <option key={type} value={type} />
              ))}
            </datalist>
            <datalist id="content-campaigns">
              {[...new Set((options.campaigns || []).filter(Boolean))].map(
                (campaign) => (
                  <option key={campaign} value={campaign} />
                )
              )}
            </datalist>
          </div>
          {field(
            'Description',
            'cf-description',
            <textarea
              id="cf-description"
              className="textarea"
              {...register('description')}
            />
          )}
        </section>

        <section className="content-form-section">
          <h3>Assignment and production</h3>
          <div className="content-form-grid">
            {field(
              'Department *',
              'cf-department',
              <select
                id="cf-department"
                className="select"
                {...register('department')}
              >
                <option value="">Select department</option>
                {departmentOptions.map((department) => (
                  <option key={department}>{department}</option>
                ))}
              </select>,
              fieldError('department')
            )}
            {field(
              'Assigned employee',
              'cf-owner',
              <select
                id="cf-owner"
                className="select"
                {...register('assignedToId')}
              >
                <option value="">Unassigned</option>
                {assigneeOptions.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                    {person.department ? ` · ${person.department}` : ''}
                  </option>
                ))}
              </select>
            )}
            {field(
              'Creative designer',
              'cf-designer',
              <select
                id="cf-designer"
                className="select"
                {...register('designerId')}
              >
                <option value="">Not assigned</option>
                {personOptions.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                    {person.department ? ` · ${person.department}` : ''}
                  </option>
                ))}
              </select>
            )}
            {field(
              'Internal reviewer',
              'cf-reviewer',
              <select
                id="cf-reviewer"
                className="select"
                {...register('internalReviewerId')}
              >
                <option value="">No reviewer assigned</option>
                {personOptions.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                    {person.department ? ` · ${person.department}` : ''}
                  </option>
                ))}
              </select>
            )}
            {field(
              'Start date',
              'cf-start',
              <input
                id="cf-start"
                type="date"
                className="input"
                {...register('startDate')}
              />
            )}
            {field(
              'Production deadline',
              'cf-final',
              <>
                <input
                  id="cf-final"
                  type="date"
                  className="input"
                  {...register('finalDeadline')}
                />
                <ProductionDeadlinePreview
                  finalDeadline={finalDeadline}
                  emptyText="Set the final deadline to preview its production target."
                />
              </>
            )}
            {field(
              'Priority',
              'cf-priority',
              <select
                id="cf-priority"
                className="select"
                {...register('priority')}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            )}
            {field(
              'Production status',
              'cf-production-status',
              <select
                id="cf-production-status"
                className="select"
                {...register('productionStatus')}
              >
                <option value="planning">Not started</option>
                <option value="in_production">In progress</option>
                <option value="smm_review">Internal review</option>
                <option value="revision_requested">Revision required</option>
                <option value="approved">Approved</option>
                <option value="completed">Completed</option>
                <option value="published">Published</option>
                <option value="cancelled">Cancelled</option>
              </select>
            )}
          </div>
          {field(
            'Production instructions',
            'cf-instructions',
            <textarea
              id="cf-instructions"
              className="textarea"
              {...register('productionInstructions')}
            />
          )}
          {field(
            'Internal notes',
            'cf-notes',
            <textarea
              id="cf-notes"
              className="textarea"
              {...register('notes')}
            />
          )}
        </section>

        <section className="content-form-section">
          <h3>Content details and creative</h3>
          <div className="content-form-grid">
            {field(
              'Caption',
              'cf-caption',
              <textarea
                id="cf-caption"
                className="textarea"
                {...register('caption')}
              />
            )}
            {field(
              'Hashtags',
              'cf-hashtags',
              <textarea
                id="cf-hashtags"
                className="textarea"
                placeholder="#brand #campaign"
                {...register('hashtags')}
              />
            )}
            {field(
              'Keywords',
              'cf-keywords',
              <textarea
                id="cf-keywords"
                className="textarea"
                {...register('keywords')}
              />
            )}
            {field(
              'Call to action',
              'cf-cta',
              <input
                id="cf-cta"
                className="input"
                {...register('callToAction')}
              />
            )}
            {field(
              'Reference / asset link',
              'cf-assets',
              <input
                id="cf-assets"
                type="url"
                className="input"
                {...register('assetLink')}
              />,
              fieldError('assetLink')
            )}
            {field(
              'Draft creative link',
              'cf-draft-link',
              <input
                id="cf-draft-link"
                type="url"
                className="input"
                {...register('draftLink')}
              />,
              fieldError('draftLink')
            )}
            {field(
              'Final creative link',
              'cf-final-link',
              <input
                id="cf-final-link"
                type="url"
                className="input"
                {...register('finalDeliveryLink')}
              />,
              fieldError('finalDeliveryLink')
            )}
          </div>
        </section>

        <section className="content-form-section">
          <h3>Approval and publishing</h3>
          <div className="content-form-grid">
            {field(
              'Approval deadline',
              'cf-approval-deadline',
              <input
                id="cf-approval-deadline"
                type="date"
                className="input"
                {...register('approvalDeadline')}
              />
            )}
            {field(
              'Publishing date',
              'cf-publish-date',
              <input
                id="cf-publish-date"
                type="date"
                className="input"
                {...register('publishedDate')}
              />
            )}
            {field(
              'Publishing time',
              'cf-publish-time',
              <input
                id="cf-publish-time"
                type="time"
                className="input"
                {...register('publishingTime')}
              />
            )}
            {field(
              'Publishing status',
              'cf-publish-status',
              <select
                id="cf-publish-status"
                className="select"
                {...register('publishingStatus')}
              >
                <option value="not_scheduled">Not scheduled</option>
                <option value="scheduled">Scheduled</option>
                <option value="publishing_failed">Publishing failed</option>
                <option value="published">Published</option>
                <option value="cancelled">Cancelled</option>
              </select>
            )}
            {field(
              'Published URL',
              'cf-published-url',
              <input
                id="cf-published-url"
                type="url"
                className="input"
                {...register('publishedUrl')}
              />,
              fieldError('publishedUrl')
            )}
          </div>
          <div className="content-approval-toggles">
            <label>
              <input
                type="checkbox"
                {...register('internalApprovalRequired')}
              />{' '}
              Internal approval required
            </label>
            <label>
              <input type="checkbox" {...register('clientApprovalRequired')} />{' '}
              Client approval required
            </label>
          </div>
        </section>
      </form>
    </Modal>
  );
}
