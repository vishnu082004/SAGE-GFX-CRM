import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Pencil,
  Plus,
  Trash2,
  FileText,
  Mail,
  MessageCircle,
  Check,
  Copy,
  Search,
  UserRoundCheck,
  Send,
  Printer,
} from 'lucide-react';
import leadsApi from '../services/leadsApi';
import departmentsApi from '../services/departmentsApi';
import usersApi from '../services/usersApi';
import { apiErrorMessage } from '../services/api';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';
import Modal from '../components/Modal';
import clientsApi from '../services/clientsApi';
import useAuth from '../hooks/useAuth';
import ProposalComposer from '../components/leads/ProposalComposer';
import AgreementEditor from '../components/leads/AgreementEditor';

const EMPTY = {
  name: '',
  company: '',
  contactPerson: '',
  email: '',
  phone: '',
  whatsapp: '',
  industry: '',
  source: '',
  status: 'new',
  estimatedValue: '',
  followUpDate: '',
  notes: '',
};
const STAGES = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'];
const FILTER_STAGES = [
  'new',
  'contacted',
  'proposal',
  'qualified',
  'won',
  'lost',
];
const label = (s) =>
  ({ qualified: 'Negotiation', proposal: 'Proposal Sent' })[s] ||
  s.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());

function proposalMessage(lead, item, fallbackSender) {
  const quote = item.proposalData || {};
  const contactName = quote.contactName || lead.contactPerson || lead.name;
  const company = quote.company || lead.company || lead.name;
  const lines = (quote.services || [])
    .filter((service) => service.selected)
    .map((service) => `- ${service.name}: INR ${Number(service.price).toLocaleString('en-IN')} ${service.unit}`);
  return [
    `Hello ${contactName},`,
    '',
    `Thank you for the opportunity to work with ${company}.`,
    quote.industry ? `Industry: ${quote.industry}` : '',
    quote.goals ? `\nYour goals\n${quote.goals}` : '',
    `\nScope and investment\n${lines.join('\n') || item.title}`,
    `Total: INR ${Number(item.amount || 0).toLocaleString('en-IN')}`,
    quote.timeline ? `\nTimeline: ${quote.timeline} from kickoff.` : '',
    quote.extraNote || item.notes || '',
    `Valid for ${quote.validDays || 15} days. Fees exclude applicable taxes and ad spend.`,
    `\nRegards,\n${quote.senderName || fallbackSender || 'Sage GFX'}\nSage GFX Digital Solutions${quote.senderPhone ? `\n${quote.senderPhone}` : ''}`,
  ].filter(Boolean).join('\n');
}

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);

function proposalDocument(lead, item) {
  const quote = item.proposalData || {};
  const company = quote.company || lead.company || lead.name;
  const contact = quote.contactName || lead.contactPerson || lead.name;
  const services = (quote.services || []).filter((service) => service.selected);
  const subtotal = services.reduce((sum, service) => sum + Number(service.price || 0), 0);
  const discountPercent = Math.max(0, Math.min(100, Number(quote.discountPercent) || 0));
  const rows = services.map((service) => `<tr><td>${escapeHtml(service.name)}</td><td>INR ${Number(service.price).toLocaleString('en-IN')} ${escapeHtml(service.unit)}</td></tr>`).join('');
  const discount = discountPercent ? `<tr><td>Discount (${discountPercent}%)</td><td>−INR ${(subtotal * discountPercent / 100).toLocaleString('en-IN')}</td></tr>` : '';
  const goals = quote.goals ? `<h2>Your goals</h2><p>${escapeHtml(quote.goals).replace(/\n/g, '<br>')}</p>` : '';
  const note = quote.extraNote ? `<h2>Notes</h2><p>${escapeHtml(quote.extraNote).replace(/\n/g, '<br>')}</p>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(item.title)}</title><style>body{font:15px/1.55 Arial,sans-serif;color:#17202b;max-width:850px;margin:36px auto;padding:0 24px}h1{font-size:26px;margin-bottom:4px}h2{font-size:17px;color:#0f766e;margin:22px 0 6px}.muted{color:#667085}table{width:100%;border-collapse:collapse;margin:8px 0}td,th{text-align:left;padding:9px;border-bottom:1px solid #dfe3ea}td:last-child,th:last-child{text-align:right;white-space:nowrap}.total td{font-weight:bold}@media print{body{margin:0 auto;padding:0 12mm}}</style></head><body><p class="muted">Sage GFX Digital Solutions · ${new Date().toLocaleDateString('en-IN')}</p><h1>${escapeHtml(item.title)}</h1><p>Prepared for ${escapeHtml(company)}${quote.industry ? ` · ${escapeHtml(quote.industry)}` : ''}</p><p>Dear ${escapeHtml(contact)},</p>${goals}<h2>Scope and investment</h2><table><thead><tr><th>Service</th><th>Fee</th></tr></thead><tbody>${rows || '<tr><td colspan="2">No services selected</td></tr>'}${discount}<tr class="total"><td>Total</td><td>INR ${Number(item.amount || 0).toLocaleString('en-IN')}</td></tr></tbody></table><h2>Timeline</h2><p>${escapeHtml(quote.timeline || 'To be discussed')} from kickoff.</p>${note}<p class="muted">This proposal is valid for ${escapeHtml(quote.validDays || 15)} days. Fees exclude applicable taxes and ad spend.</p><p>Warm regards,<br><strong>${escapeHtml(quote.senderName || 'Sage GFX')}</strong><br>Sage GFX Digital Solutions${quote.senderPhone ? `<br>${escapeHtml(quote.senderPhone)}` : ''}</p></body></html>`;
}

export default function Leads() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [rows, setRows] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [proposalLeadId, setProposalLeadId] = useState(null);
  const [agreementProposalId, setAgreementProposalId] = useState(null);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [convertingId, setConvertingId] = useState(null);
  const notice = useNotice();
  const { user } = useAuth();

  useEffect(() => {
    if (searchParams.get('create') !== '1') return;
    setForm({ ...EMPTY });
    const next = new URLSearchParams(searchParams);
    next.delete('create');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  async function reload() {
    try {
      setRows(await leadsApi.list());
      setError('');
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not load leads'));
      setRows([]);
    }
  }
  useEffect(() => {
    reload();
  }, []);
  useEffect(() => {
    departmentsApi
      .list()
      .then(setDepartments)
      .catch(() => { });
    usersApi
      .options()
      .then(setEmployees)
      .catch(() => { });
  }, []);

  function change(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const payload = {
      ...form,
      estimatedValue: form.estimatedValue || null,
      followUpDate: form.followUpDate || null,
    };
    try {
      if (form.id) await leadsApi.update(form.id, payload);
      else await leadsApi.create(payload);
      setForm(null);
      await reload();
      notice(form.id ? 'Lead updated.' : 'Lead added.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save lead'));
    } finally {
      setSaving(false);
    }
  }
  async function updateStage(lead, status) {
    try {
      await leadsApi.update(lead.id, {
        ...lead,
        status,
        departmentId: lead.department?.id ?? null,
        assignedToId: lead.assignedTo?.id ?? null,
      });
      await reload();
      notice(`Lead moved to ${label(status)}.`);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not update lead stage'));
    }
  }

  async function convertLead(lead) {
    if (
      !window.confirm(
        `Create a client record from ${lead.company || lead.name} and mark this lead as Won?`
      )
    )
      return;
    setConvertingId(lead.id);
    setError('');
    let createdClient;
    try {
      createdClient = await clientsApi.create({
        name: lead.company || lead.name,
        contactPerson: lead.contactPerson || lead.name,
        email: lead.email || null,
        phone: lead.phone || lead.whatsapp || null,
        status: 'active',
        startDate: new Date().toISOString().slice(0, 10),
        notes: [
          `Converted from lead #${lead.id}.`,
          lead.industry ? `Industry: ${lead.industry}` : null,
          lead.whatsapp ? `WhatsApp: ${lead.whatsapp}` : null,
          lead.notes,
        ]
          .filter(Boolean)
          .join('\n\n'),
      });
      await leadsApi.update(lead.id, {
        ...lead,
        status: 'won',
        departmentId: lead.department?.id ?? null,
        assignedToId: lead.assignedTo?.id ?? null,
      });
      await reload();
      setSelectedLeadId(lead.id);
      notice(
        `Client ${createdClient.name} created from this lead. The client record notes the source lead.`
      );
    } catch (err) {
      if (createdClient?.id) {
        try {
          await clientsApi.remove(createdClient.id);
        } catch {
          /* keep the original API error visible */
        }
      }
      setError(apiErrorMessage(err, 'Could not convert this lead to a client'));
    } finally {
      setConvertingId(null);
    }
  }
  async function remove(row) {
    if (!window.confirm(`Delete lead “${row.name}”?`)) return;
    try {
      await leadsApi.remove(row.id);
      await reload();
      notice('Lead deleted.');
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not delete lead'));
    }
  }

  async function saveProposal(payload) {
    try {
      await leadsApi.createProposal(proposalLeadId, payload);
      setProposalLeadId(null);
      await reload();
      notice('Proposal saved.');
    } catch (e) {
      const message = apiErrorMessage(e, 'Could not save proposal');
      setError(message);
      throw new Error(message);
    }
  }
  async function changeProposalStatus(proposalId, status) {
    try {
      await leadsApi.setProposalStatus(proposalId, status);
      await reload();
      if (status === 'accepted') {
        setAgreementProposalId(proposalId);
        notice('Proposal accepted. Review the generated service agreement.');
      }
      if (status === 'sent')
        notice(
          'Marked as sent externally. No message was sent by SageGFX CRM.'
        );
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not update proposal'));
    }
  }
  async function saveAgreement(proposalId, payload) {
    try {
      await leadsApi.updateProposalAgreement(proposalId, payload);
      await reload();
      setAgreementProposalId(null);
      notice('Service agreement saved.');
    } catch (e) {
      const message = apiErrorMessage(e, 'Could not save agreement');
      setError(message);
      throw new Error(message);
    }
  }
  function openProposalDraft(lead, item, channel) {
    const quote = item.proposalData || {};
    const body = proposalMessage(lead, item, user?.name);
    const email = quote.email || lead.email;
    if (channel === 'email') {
      if (!email) {
        notice('Add a client email before opening an email draft.');
        return;
      }
      window.open(
        `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(item.title)}&body=${encodeURIComponent(body)}`,
        '_blank',
        'noopener'
      );
      notice(
        'Email draft opened. Send it in your email app, then mark the proposal as sent here.'
      );
      return;
    }
    let phone = String(quote.whatsapp || lead.whatsapp || lead.phone || '').replace(/\D/g, '');
    if (phone.length === 10) phone = `91${phone}`;
    if (phone.length < 10) {
      notice('Add a client WhatsApp number before opening a WhatsApp draft.');
      return;
    }
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(body)}`,
      '_blank',
      'noopener,noreferrer'
    );
    notice(
      'WhatsApp draft opened. Press Send in WhatsApp, then mark the proposal as sent here.'
    );
  }
  async function copyProposal(lead, item) {
    try {
      await navigator.clipboard.writeText(proposalMessage(lead, item, user?.name));
      notice('Proposal text copied.');
    } catch {
      notice('Clipboard access was blocked by the browser.');
    }
  }
  function printProposal(lead, item) {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      notice('Allow the print window, then try again.');
      return;
    }
    printWindow.opener = null;
    printWindow.document.open();
    printWindow.document.write(proposalDocument(lead, item));
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }

  const visibleRows = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return (rows || []).filter(
      (row) =>
        (stageFilter === 'all' || row.status === stageFilter) &&
        (!needle ||
          [
            row.name,
            row.company,
            row.contactPerson,
            row.email,
            row.phone,
            row.whatsapp,
            row.industry,
            row.source,
          ].some((value) =>
            String(value || '')
              .toLocaleLowerCase()
              .includes(needle)
          ))
    );
  }, [rows, search, stageFilter]);
  const selectedLead =
    (rows || []).find((row) => row.id === selectedLeadId) || null;
  const stageCounts = useMemo(
    () =>
      Object.fromEntries(
        STAGES.map((stage) => [
          stage,
          (rows || []).filter((row) => row.status === stage).length,
        ])
      ),
    [rows]
  );
  const sentProposalCount = (rows || []).reduce(
    (count, lead) =>
      count +
      (lead.proposals || []).filter(
        (item) => item.status === 'sent' || item.sentAt
      ).length,
    0
  );
  const kpis = [
    [
      'Total Active Leads',
      (rows || []).filter((row) => !['won', 'lost'].includes(row.status))
        .length,
      'blue',
    ],
    ['Proposals Sent', sentProposalCount, 'amber'],
    ['In Negotiation', stageCounts.qualified || 0, 'blue'],
    ['Converted to Clients', stageCounts.won || 0, 'green'],
  ];

  return (
    <div className="leads-page">
      <div className="page-head">
        <div>
          <h1>Leads &amp; Proposals</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            Track incoming agency prospects, send customized service proposals
            directly to clients, and convert won deals
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setError('');
            setForm({ ...EMPTY });
          }}
        >
          <Plus size={15} />
          Add Lead
        </button>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      <div className="lead-kpi-grid">
        {kpis.map(([title, value, color]) => (
          <div className={`lead-kpi-card lead-kpi-${color}`} key={title}>
            <strong>{value}</strong>
            <span>{title}</span>
          </div>
        ))}
      </div>
      <div className="lead-filter-row">
        <label className="lead-search">
          <Search size={15} />
          <input
            className="input"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search leads or contacts..."
            aria-label="Search leads"
          />
        </label>
        <div
          className="lead-stage-filters"
          role="group"
          aria-label="Filter leads by stage"
        >
          <button
            type="button"
            className={`btn btn-sm${stageFilter === 'all' ? ' btn-primary' : ''}`}
            onClick={() => setStageFilter('all')}
          >
            All
          </button>
          {FILTER_STAGES.map((stage) => (
            <button
              type="button"
              key={stage}
              className={`btn btn-sm${stageFilter === stage ? ' btn-primary' : ''}`}
              onClick={() => setStageFilter(stage)}
            >
              {label(stage)}
            </button>
          ))}
        </div>
      </div>
      {form && (
        <Modal
          title={form.id ? `Edit ${form.company || form.name}` : 'Add New Lead'}
          onClose={() => setForm(null)}
          width={640}
          className="reference-form-modal"
          footer={
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setForm(null)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="lead-form"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? 'Saving…' : 'Save Lead'}
              </button>
            </>
          }
        >
          {!form.id && (
            <p className="reference-form-subtitle">
              Capture prospect details and interested agency services
            </p>
          )}
          <form id="lead-form" onSubmit={save}>
            <div className="grid-2">
              <label className="field">
                Lead / Brand Name *
                <input
                  className="input"
                  required
                  value={form.name || ''}
                  onChange={(e) => change('name', e.target.value)}
                  placeholder="e.g., Horizon Realty"
                />
              </label>
              <label className="field">
                Lead Source
                <input
                  className="input"
                  value={form.source || ''}
                  onChange={(e) => change('source', e.target.value)}
                  placeholder="Website inquiry"
                />
              </label>
              <label className="field">
                Contact Name *
                <input
                  className="input"
                  required
                  value={form.contactPerson || ''}
                  onChange={(e) => change('contactPerson', e.target.value)}
                  placeholder="Decision maker name"
                />
              </label>
              <label className="field">
                Client Email
                <input
                  className="input"
                  type="email"
                  value={form.email || ''}
                  onChange={(e) => change('email', e.target.value)}
                  placeholder="client@brand.com"
                />
              </label>
              <label className="field">
                Phone
                <input
                  className="input"
                  value={form.phone || ''}
                  onChange={(e) => change('phone', e.target.value)}
                  placeholder="+91 98400 00000"
                />
              </label>
              <label className="field">
                WhatsApp number
                <input
                  className="input"
                  value={form.whatsapp || ''}
                  onChange={(e) => change('whatsapp', e.target.value)}
                  placeholder="Country code and number"
                />
              </label>
              <label className="field">
                Interested Department
                <select
                  className="select"
                  value={form.department?.id || form.departmentId || ''}
                  onChange={(e) =>
                    change(
                      'departmentId',
                      e.target.value ? Number(e.target.value) : null
                    )
                  }
                >
                  <option value="">Choose a department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              Requirement Notes
              <textarea
                className="textarea"
                value={form.notes || ''}
                onChange={(e) => change('notes', e.target.value)}
                placeholder="Brief client goals and deliverables discussed…"
              />
            </label>
            <details className="reference-form-advanced">
              <summary>Additional lead details</summary>
              <div className="grid-2">
                <label className="field">
                  Company
                  <input
                    className="input"
                    value={form.company || ''}
                    onChange={(e) => change('company', e.target.value)}
                  />
                </label>
                <label className="field">
                  Industry
                  <input
                    className="input"
                    value={form.industry || ''}
                    onChange={(e) => change('industry', e.target.value)}
                    placeholder="Healthcare, real estate..."
                  />
                </label>
                <label className="field">
                  Stage
                  <select
                    className="select"
                    value={form.status}
                    onChange={(e) => change('status', e.target.value)}
                  >
                    {STAGES.map((s) => (
                      <option key={s} value={s}>
                        {label(s)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Estimated value
                  <input
                    className="input"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.estimatedValue || ''}
                    onChange={(e) => change('estimatedValue', e.target.value)}
                  />
                </label>
                <label className="field">
                  Follow-up date
                  <input
                    className="input"
                    type="date"
                    value={form.followUpDate || ''}
                    onChange={(e) => change('followUpDate', e.target.value)}
                  />
                </label>
                <label className="field">
                  Lead owner
                  <select
                    className="select"
                    value={form.assignedTo?.id || form.assignedToId || ''}
                    onChange={(e) =>
                      change(
                        'assignedToId',
                        e.target.value ? Number(e.target.value) : null
                      )
                    }
                  >
                    <option value="">Unassigned</option>
                    {employees.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </details>
          </form>
        </Modal>
      )}
      <div className="table-wrap leads-table-wrap">
        <table className="table leads-table">
          <thead>
            <tr>
              <th>Lead / Brand</th>
              <th>Client Contact</th>
              <th>Interested Services / Department</th>
              <th>Stage</th>
              <th>Proposals</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr>
                <td colSpan="6">
                  <Loading block />
                </td>
              </tr>
            ) : visibleRows.length === 0 ? (
              <tr>
                <td colSpan="6" className="empty">
                  No leads match these filters.
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => {
                const sentCount = (row.proposals || []).filter(
                  (item) => item.status === 'sent' || item.sentAt
                ).length;
                const serviceTags =
                  row.interestedServices || row.services || [];
                return (
                  <tr key={row.id}>
                    <td>
                      <button
                        type="button"
                        className="link lead-name-button"
                        onClick={() => setSelectedLeadId(row.id)}
                      >
                        <strong>{row.company || row.name}</strong>
                      </button>
                      <div className="muted">
                        {row.source || 'Prospective client'}
                        {row.company && row.name !== row.company
                          ? ` · ${row.name}`
                          : ''}
                      </div>
                    </td>
                    <td>
                      <strong>{row.contactPerson || row.name}</strong>
                      <div className="muted">
                        {row.email || row.phone || 'Contact details not added'}
                      </div>
                    </td>
                    <td>
                      <div className="lead-service-tags">
                        {serviceTags.length ? (
                          serviceTags.map((service) => (
                            <span key={service.id || service.name || service}>
                              {service.name || service}
                            </span>
                          ))
                        ) : row.department?.name ? (
                          <span>{row.department.name}</span>
                        ) : (
                          <span className="lead-no-services">
                            Not specified
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <select
                        aria-label={`Stage for ${row.name}`}
                        className="select lead-stage-select"
                        value={row.status}
                        onChange={(event) =>
                          updateStage(row, event.target.value)
                        }
                      >
                        {STAGES.map((stage) => (
                          <option key={stage} value={stage}>
                            {label(stage)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        className={`lead-proposal-count${sentCount ? ' is-sent' : ''}`}
                        type="button"
                        onClick={() => {
                          setSelectedLeadId(row.id);
                          setProposalLeadId(row.id);
                        }}
                      >
                        <FileText size={13} />
                        {sentCount} Sent
                      </button>
                    </td>
                    <td>
                      <div className="lead-row-actions">
                        <button
                          className="btn btn-primary btn-sm"
                          type="button"
                          onClick={() => {
                            setSelectedLeadId(row.id);
                            setProposalLeadId(row.id);
                          }}
                        >
                          <Send size={13} />
                          Send Proposal
                        </button>
                        <button
                          className="btn btn-sm lead-convert-button"
                          type="button"
                          disabled={
                            row.status === 'won' || convertingId === row.id
                          }
                          onClick={() => convertLead(row)}
                        >
                          <UserRoundCheck size={13} />
                          {convertingId === row.id
                            ? 'Converting...'
                            : 'Convert'}
                        </button>
                        <button
                          className="icon-btn lead-row-edit"
                          type="button"
                          aria-label={`Edit ${row.name}`}
                          onClick={() => {
                            setError('');
                            setForm({ ...EMPTY, ...row });
                          }}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          className="icon-btn lead-row-edit"
                          type="button"
                          aria-label={`Delete ${row.name}`}
                          onClick={() => remove(row)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {selectedLead && (
        <section
          className="card lead-detail-panel"
          aria-labelledby="lead-detail-title"
        >
          <div className="lead-detail-heading">
            <div>
              <h2 id="lead-detail-title">
                {selectedLead.company || selectedLead.name}
              </h2>
              <p className="muted">Lead brief and notes</p>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close lead details"
              onClick={() => setSelectedLeadId(null)}
            >
              ×
            </button>
          </div>
          <div className="lead-detail-grid">
            <div>
              <span className="muted">Contact</span>
              <strong>{selectedLead.contactPerson || selectedLead.name}</strong>
            </div>
            <div>
              <span className="muted">Email</span>
              <strong>{selectedLead.email || '—'}</strong>
            </div>
            <div>
              <span className="muted">Phone</span>
              <strong>{selectedLead.phone || '—'}</strong>
            </div>
            <div>
              <span className="muted">WhatsApp</span>
              <strong>{selectedLead.whatsapp || '—'}</strong>
            </div>
            <div>
              <span className="muted">Industry</span>
              <strong>{selectedLead.industry || '—'}</strong>
            </div>
            <div>
              <span className="muted">Source / owner</span>
              <strong>
                {[selectedLead.source, selectedLead.assignedTo?.name]
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </strong>
            </div>
          </div>
          <p className="lead-notes">
            {selectedLead.notes || 'No notes recorded.'}
          </p>
          <div className="lead-detail-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setProposalLeadId(selectedLead.id);
              }}
            >
              <Plus size={14} />
              Send proposal
            </button>
            <button
              type="button"
              className="btn"
              disabled={
                selectedLead.status === 'won' ||
                convertingId === selectedLead.id
              }
              onClick={() => convertLead(selectedLead)}
            >
              <UserRoundCheck size={14} />
              {convertingId === selectedLead.id
                ? 'Converting…'
                : 'Convert to client'}
            </button>
          </div>
          <h3 className="section-title">Sent proposals history</h3>
          {selectedLead.proposals?.length ? (
            <ul className="list-plain">
              {selectedLead.proposals.map((p) => (
                <li key={p.id} className="proposal-history-row">
                  <span>
                    <strong>{p.title}</strong> ·{' '}
                    {p.amount ? Number(p.amount).toLocaleString() : 'No amount'}{' '}
                    ·{' '}
                    {p.sentAt
                      ? `Marked sent ${new Date(p.sentAt).toLocaleDateString()}`
                      : 'Draft / not sent'}
                  </span>
                  <span className="proposal-history-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!(p.proposalData?.email || selectedLead.email)}
                      onClick={() =>
                        openProposalDraft(selectedLead, p, 'email')
                      }
                    >
                      <Mail size={13} />
                      Email
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!(p.proposalData?.whatsapp || selectedLead.whatsapp || selectedLead.phone)}
                      onClick={() =>
                        openProposalDraft(selectedLead, p, 'whatsapp')
                      }
                    >
                      <MessageCircle size={13} />
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => copyProposal(selectedLead, p)}
                    >
                      <Copy size={13} />
                      Copy text
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => printProposal(selectedLead, p)}
                    >
                      <Printer size={13} />
                      PDF / Print
                    </button>
                    {p.status !== 'sent' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => changeProposalStatus(p.id, 'sent')}
                      >
                        <Check size={13} />
                        Mark sent externally
                      </button>
                    )}
                    {p.status === 'accepted' && p.agreementData && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => setAgreementProposalId(p.id)}
                      >
                        Service agreement
                      </button>
                    )}
                    <select
                      aria-label={`Status for ${p.title}`}
                      className="select"
                      style={{ width: 130 }}
                      value={p.status}
                      onChange={(e) =>
                        changeProposalStatus(p.id, e.target.value)
                      }
                    >
                      {['draft', 'accepted', 'rejected', 'expired'].map((s) => (
                        <option key={s} value={s}>
                          {label(s)}
                        </option>
                      ))}
                    </select>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No proposals recorded yet.</p>
          )}
        </section>
      )}
      {proposalLeadId && (() => {
        const lead = rows?.find((row) => row.id === proposalLeadId);
        return lead ? (
          <ProposalComposer
            lead={lead}
            user={user}
            onClose={() => setProposalLeadId(null)}
            onSave={saveProposal}
          />
        ) : null;
      })()}
      {agreementProposalId && (() => {
        const lead = (rows || []).find((row) => row.proposals?.some((item) => item.id === agreementProposalId));
        const proposal = lead?.proposals?.find((item) => item.id === agreementProposalId);
        return lead && proposal?.agreementData ? (
          <AgreementEditor
            lead={lead}
            proposal={proposal}
            onClose={() => setAgreementProposalId(null)}
            onSave={saveAgreement}
          />
        ) : null;
      })()}
    </div>
  );
}
