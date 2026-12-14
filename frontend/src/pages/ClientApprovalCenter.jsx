import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, ExternalLink, RefreshCw, Send } from 'lucide-react';
import contentApprovalApi from '../services/contentApprovalApi';
import ContentCalendarSubnav from '../components/content/ContentCalendarSubnav';
import contentApi from '../services/contentApi';
import useAuth from '../hooks/useAuth';
import { safeHttpUrl } from '../utils/format';
import Modal from '../components/Modal';

const RESPONSE_OPTIONS = [
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['changes_requested', 'Changes requested'],
  ['no_response', 'No response'],
  ['follow_up_required', 'Follow-up required'],
];
const label = (value) =>
  String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
const errorText = (error) =>
  error?.response?.data?.message || error?.message || 'Request failed.';
const newRequestId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `approval-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

export default function ClientApprovalCenter() {
  const { user, hasRole } = useAuth();
  const [approvals, setApprovals] = useState([]);
  const [revisions, setRevisions] = useState([]);
  const [content, setContent] = useState([]);
  const [people, setPeople] = useState([]);
  const [contentId, setContentId] = useState('');
  const [submissionLink, setSubmissionLink] = useState('');
  const [channel, setChannel] = useState('whatsapp');
  const [submissionRequestId, setSubmissionRequestId] = useState(newRequestId);
  const [responseById, setResponseById] = useState({});
  const [revisionLinks, setRevisionLinks] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [previewApproval, setPreviewApproval] = useState(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [rows, calendar, revisionRows, options] = await Promise.all([
        contentApprovalApi.list(),
        contentApi.list(),
        contentApprovalApi.revisions(),
        contentApi.options(),
      ]);
      setApprovals(rows);
      setContent(calendar.items || []);
      setRevisions(revisionRows);
      setPeople(options.people || []);
    } catch (loadError) {
      setError(errorText(loadError));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await contentApprovalApi.submit(Number(contentId), {
        submissionLink: submissionLink || null,
        channel,
        requestId: submissionRequestId,
      });
      setSubmissionLink('');
      setNotice(
        'Submission recorded. Send the link to the client using your usual channel.'
      );
      setChannel('whatsapp');
      setSubmissionRequestId(newRequestId());
      await load();
    } catch (submitError) {
      setError(errorText(submitError));
    } finally {
      setBusy(false);
    }
  }

  async function recordResponse(id) {
    const value = responseById[id] || {};
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await contentApprovalApi.respond(id, {
        responseStatus: value.status || 'approved',
        clientFeedback: value.feedback || '',
        nextFollowUpDate: value.followUpDate || null,
        assignedToId: value.assignedToId ? Number(value.assignedToId) : null,
      });
      setNotice(
        value.status === 'changes_requested'
          ? 'Correction recorded and linked to a revision task.'
          : 'Client response recorded.'
      );
      await load();
    } catch (responseError) {
      setError(errorText(responseError));
    } finally {
      setBusy(false);
    }
  }

  async function submitRevision(row) {
    const link = revisionLinks[row.id];
    if (!link) {
      setError('Add the revised work link before submitting.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await contentApprovalApi.submitRevision(row.contentId, link);
      setNotice('Revised work submitted to SMM for review.');
      await load();
    } catch (submitError) {
      setError(errorText(submitError));
    } finally {
      setBusy(false);
    }
  }

  async function finalize(id) {
    if (!window.confirm('Mark this content as finally approved by the client?'))
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await contentApprovalApi.finalize(id);
      setNotice('Final approval recorded.');
      await load();
    } catch (finalizeError) {
      setError(errorText(finalizeError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page approval-center-page">
      <div className="page-header">
        <div>
          <h1>Client Approval Center</h1>
          <p>
            Record client responses and keep each submitted version in the CRM.
          </p>
        </div>
        <button
          className="btn btn-sm"
          type="button"
          onClick={load}
          disabled={busy}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      <ContentCalendarSubnav />
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      <section className="card approval-panel">
        <header className="card-head approval-panel-head">
          <div>
            <h2>Submit content to a client</h2>
            <p>
              Choose the content, add its share link, and record how it was
              sent.
            </p>
          </div>
        </header>
        <div className="card-body approval-panel-body">
          <form className="approval-submit-form" onSubmit={submit}>
            <label className="field">
              Content
              <select
                className="select"
                required
                value={contentId}
                onChange={(e) => {
                  setContentId(e.target.value);
                  setSubmissionRequestId(newRequestId());
                }}
              >
                <option value="">Choose content…</option>
                {content.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.clientName || item.client?.name || 'No client'} ·{' '}
                    {item.topic || `Content ${item.id}`}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Submission link
              <input
                className="input"
                type="url"
                value={submissionLink}
                onChange={(e) => setSubmissionLink(e.target.value)}
                placeholder="https://…"
              />
            </label>
            <label className="field">
              Communication channel
              <select
                className="select"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="email">Email</option>
                <option value="phone">Phone</option>
                <option value="other">Other</option>
              </select>
            </label>
            <div className="approval-submit-actions">
              <button className="btn btn-primary" disabled={busy || !contentId}>
                <Send size={14} /> Record submission
              </button>
            </div>
          </form>
        </div>
      </section>
      <section className="card approval-panel">
        <header className="card-head approval-panel-head">
          <div>
            <h2>Submission history</h2>
            <p>
              Review responses and record the next action for each submission.
            </p>
          </div>
          <span className="approval-count">
            {approvals.length}{' '}
            {approvals.length === 1 ? 'submission' : 'submissions'}
          </span>
        </header>
        <div className="card-body approval-panel-body">
          {busy && !approvals.length ? (
            <p className="muted approval-empty">Loading approval records…</p>
          ) : !approvals.length ? (
            <p className="empty approval-empty">
              No client submissions have been recorded.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Client / Content</th>
                    <th>Type / Assigned employee</th>
                    <th>Team</th>
                    <th>Version</th>
                    <th>Channel</th>
                    <th>Submitted</th>
                    <th>Status</th>
                    <th>Feedback</th>
                    <th>Creative</th>
                    <th>Response actions</th>
                  </tr>
                </thead>
                <tbody>
                  {approvals.map((row) => {
                    const draft = responseById[row.id] || {};
                    const contentItem = content.find(
                      (item) => String(item.id) === String(row.contentId)
                    );
                    const rawCreativeUrl =
                      row.submissionLink ||
                      contentItem?.finalDeliveryLink ||
                      contentItem?.draftLink ||
                      '';
                    const creativeUrl = safeHttpUrl(rawCreativeUrl);
                    return (
                      <tr key={row.id}>
                        <td>
                          <strong>{row.client?.name}</strong>
                          <br />
                          {row.contentTitle || `Content ${row.contentId}`}
                        </td>
                        <td>
                          {contentItem?.contentType || '—'}
                          <br />
                          <span className="muted">
                            {contentItem?.assignedTo?.name || 'Unassigned'}
                          </span>
                        </td>
                        <td>{row.department || '—'}</td>
                        <td>v{row.submissionVersion}</td>
                        <td>{label(row.channel)}</td>
                        <td>
                          {row.submittedAt
                            ? new Date(row.submittedAt).toLocaleString()
                            : '—'}
                        </td>
                        <td>{label(row.responseStatus)}</td>
                        <td>
                          {row.responses?.length
                            ? row.responses.map((response) => (
                                <small
                                  className="approval-response-event"
                                  key={response.id}
                                >
                                  {label(response.status)}
                                  {response.feedback
                                    ? ` · ${response.feedback}`
                                    : ''}
                                  {response.responseDate
                                    ? ` · ${new Date(response.responseDate).toLocaleDateString()}`
                                    : ''}
                                </small>
                              ))
                            : row.clientFeedback || '—'}
                          {row.correctionTaskId && (
                            <small className="muted">
                              Task #{row.correctionTaskId}
                            </small>
                          )}
                        </td>
                        <td>
                          {creativeUrl ? (
                            <div className="approval-creative-actions">
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() =>
                                  setPreviewApproval({
                                    row,
                                    contentItem,
                                    url: creativeUrl,
                                  })
                                }
                              >
                                <ExternalLink size={13} /> View
                              </button>
                              <a
                                className="btn btn-sm"
                                href={creativeUrl}
                                download
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <Download size={13} /> Download
                              </a>
                            </div>
                          ) : (
                            rawCreativeUrl || '—'
                          )}
                        </td>
                        <td>
                          <div className="approval-actions">
                            <select
                              className="select"
                              aria-label={`Response for submission ${row.id}`}
                              value={draft.status || 'approved'}
                              onChange={(e) =>
                                setResponseById((old) => ({
                                  ...old,
                                  [row.id]: {
                                    ...draft,
                                    status: e.target.value,
                                  },
                                }))
                              }
                            >
                              {RESPONSE_OPTIONS.map(([value, text]) => (
                                <option key={value} value={value}>
                                  {text}
                                </option>
                              ))}
                            </select>
                            <input
                              className="input"
                              aria-label={`Client feedback for submission ${row.id}`}
                              value={draft.feedback ?? ''}
                              onChange={(e) =>
                                setResponseById((old) => ({
                                  ...old,
                                  [row.id]: {
                                    ...draft,
                                    feedback: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Client feedback"
                            />
                            <input
                              className="input"
                              type="date"
                              aria-label={`Follow-up date for submission ${row.id}`}
                              value={draft.followUpDate || ''}
                              onChange={(e) =>
                                setResponseById((old) => ({
                                  ...old,
                                  [row.id]: {
                                    ...draft,
                                    followUpDate: e.target.value,
                                  },
                                }))
                              }
                            />
                            {draft.status === 'changes_requested' && (
                              <select
                                className="select"
                                aria-label={`Assign correction for submission ${row.id}`}
                                value={draft.assignedToId || ''}
                                onChange={(e) =>
                                  setResponseById((old) => ({
                                    ...old,
                                    [row.id]: {
                                      ...draft,
                                      assignedToId: e.target.value,
                                    },
                                  }))
                                }
                              >
                                <option value="">Use current assignee</option>
                                {people
                                  .filter(
                                    (person) =>
                                      person.department === row.department
                                  )
                                  .map((person) => (
                                    <option key={person.id} value={person.id}>
                                      {person.name}
                                    </option>
                                  ))}
                              </select>
                            )}
                            <button
                              className="btn btn-sm"
                              type="button"
                              disabled={busy}
                              onClick={() => recordResponse(row.id)}
                            >
                              Record response
                            </button>
                            {row.responseStatus === 'approved' && (
                              <button
                                className="btn btn-sm btn-primary"
                                type="button"
                                disabled={busy}
                                onClick={() => finalize(row.id)}
                              >
                                <Check size={13} /> Final approve
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
      <section className="card approval-panel">
        <header className="card-head approval-panel-head">
          <div>
            <h2>Corrections and revisions</h2>
            <p>
              Track requested changes and submit revised work back for review.
            </p>
          </div>
          <span className="approval-count">
            {revisions.length}{' '}
            {revisions.length === 1 ? 'revision' : 'revisions'}
          </span>
        </header>
        <div className="card-body approval-panel-body">
          {!revisions.length ? (
            <p className="empty approval-empty">
              No revisions have been requested.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Content / client</th>
                    <th>Department</th>
                    <th>Version</th>
                    <th>Client feedback</th>
                    <th>Assigned to</th>
                    <th>Status / revised link</th>
                  </tr>
                </thead>
                <tbody>
                  {revisions.map((row) => {
                    const maySubmit =
                      hasRole('admin') ||
                      (hasRole('department_manager') &&
                        user?.department?.name === row.department) ||
                      row.assignedTo?.id === user?.id;
                    return (
                      <tr key={row.id}>
                        <td>
                          <strong>{row.contentTitle}</strong>
                          <br />
                          {row.clientName || '—'}
                        </td>
                        <td>{row.department || '—'}</td>
                        <td>v{row.revisionNumber}</td>
                        <td>{row.feedback || '—'}</td>
                        <td>{row.assignedTo?.name || 'Unassigned'}</td>
                        <td>
                          {row.status === 'completed' ? (
                            <span>
                              {label(row.status)}
                              {safeHttpUrl(row.submissionLink) && (
                                <a
                                  href={safeHttpUrl(row.submissionLink)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {' '}
                                  · revised work
                                </a>
                              )}
                            </span>
                          ) : maySubmit ? (
                            <div className="revision-submit">
                              <input
                                className="input"
                                type="url"
                                placeholder="Revised work link"
                                value={revisionLinks[row.id] || ''}
                                onChange={(e) =>
                                  setRevisionLinks((old) => ({
                                    ...old,
                                    [row.id]: e.target.value,
                                  }))
                                }
                              />
                              <button
                                className="btn btn-sm"
                                type="button"
                                disabled={busy}
                                onClick={() => submitRevision(row)}
                              >
                                Submit to SMM
                              </button>
                            </div>
                          ) : (
                            label(row.status)
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
      {previewApproval && (
        <Modal
          title={`${previewApproval.row.contentTitle || 'Content'} · v${previewApproval.row.submissionVersion}`}
          onClose={() => setPreviewApproval(null)}
          width="760px"
        >
          <div className="approval-version-preview">
            <p>
              <strong>{previewApproval.row.client?.name || 'Client'}</strong> ·{' '}
              {previewApproval.contentItem?.contentType || 'Creative'} ·{' '}
              {previewApproval.contentItem?.assignedTo?.name || 'Unassigned'}
            </p>
            <div className="approval-creative-actions">
              {safeHttpUrl(previewApproval.url) && (
                <>
                  <a
                    className="btn btn-sm btn-primary"
                    href={safeHttpUrl(previewApproval.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={14} /> Open creative
                  </a>
                  <a
                    className="btn btn-sm"
                    href={safeHttpUrl(previewApproval.url)}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Download size={14} /> Download version
                  </a>
                </>
              )}
            </div>
            <section>
              <h3>Version history</h3>
              {approvals
                .filter(
                  (row) =>
                    String(row.contentId) ===
                    String(previewApproval.row.contentId)
                )
                .sort((a, b) => a.submissionVersion - b.submissionVersion)
                .map((row) => (
                  <div className="approval-version-row" key={row.id}>
                    <span>
                      v{row.submissionVersion} ·{' '}
                      {row.submittedAt
                        ? new Date(row.submittedAt).toLocaleString()
                        : 'Submission date unavailable'}
                    </span>
                    <span>{label(row.responseStatus)}</span>
                    {safeHttpUrl(row.submissionLink) && (
                      <a
                        href={safeHttpUrl(row.submissionLink)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open submitted version
                      </a>
                    )}
                  </div>
                ))}
            </section>
          </div>
        </Modal>
      )}
    </main>
  );
}
