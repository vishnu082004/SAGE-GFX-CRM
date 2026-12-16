import React, { useState } from 'react';
import { Copy, Mail, MessageCircle, Printer } from 'lucide-react';
import Modal from '../Modal';

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const fallback = {
  effectiveDate: today(),
  customerFatherName: '',
  customerAge: '',
  customerAddress: '',
  scopeText: '',
  lateFeePercent: '',
  suspensionDays: '',
  indemnitySurvivalYears: '',
  discussionDays: '',
  arbitrationDays: '',
  arbitrationInstitution: '',
  serviceProviderParagraph: 'Sage GFX Digital Solutions, having its principal office at [enter provider address], hereinafter referred to as the Service Provider.',
};
const valueOrBlank = (value) => value === null || value === undefined || value === '' ? '__________' : String(value);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function agreementMarkup(lead, proposal, data) {
  const quote = proposal.proposalData || {};
  const date = data.effectiveDate ? new Date(`${data.effectiveDate}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '__________';
  const scope = data.scopeText.split('\n').filter(Boolean).map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  const customer = escapeHtml(quote.contactName || lead.contactPerson || lead.name || '__________');
  const company = escapeHtml(quote.company || lead.company || lead.name || '__________');
  const fee = escapeHtml(valueOrBlank(data.lateFeePercent));
  const suspension = escapeHtml(valueOrBlank(data.suspensionDays));
  const survival = escapeHtml(valueOrBlank(data.indemnitySurvivalYears));
  const discussion = escapeHtml(valueOrBlank(data.discussionDays));
  const arbitration = escapeHtml(valueOrBlank(data.arbitrationDays));
  const institution = escapeHtml(valueOrBlank(data.arbitrationInstitution));
  const address = escapeHtml(valueOrBlank(data.customerAddress));
  const father = escapeHtml(valueOrBlank(data.customerFatherName));
  const age = escapeHtml(valueOrBlank(data.customerAge));
  const provider = escapeHtml(valueOrBlank(data.serviceProviderParagraph));
  const sections = [
    ['Requirements from Customer', 'The Customer will provide suitable images, video, relevant information, and materials required for the agreed work.'],
    ['Security and Account Access', 'Access to Customer social media accounts will be limited to authorized personnel. Credentials should be shared through secure password-management channels, devices should use current security protections, and access and recovery details should be reviewed periodically.'],
    ['Commitment Period', 'The template minimum commitment is six (6) months from the Effective Date. After the initial term, either party may terminate with sixty (60) days written notice.'],
    ['Payment, Taxes, and Late Payment', `The template calls for full prepayment for the initial six-month term, followed by monthly payments in advance by the 5th calendar day. Late payment fee: ${fee}% per month or fraction thereof. Services may be suspended ${suspension} days after a missed due date. Applicable GST is stated as 18%, in addition to quoted fees.`],
    ['Cancellation and Termination', 'The template requires written notice at least sixty (60) days in advance and completion of the initial six-month term, except with both parties’ written consent. Outstanding amounts, return or deletion of information, and transition assistance are addressed on termination.'],
    ['Confidentiality', 'Both parties will protect confidential business, financial, customer, strategy, and other sensitive information; use it only for this engagement; restrict access to people who need it; and return or securely destroy it when required. The source template describes these obligations as continuing after termination.'],
    ['Liability and Indemnity', 'The source template excludes indirect and consequential damages, caps provider liability by reference to fees paid for the related services during the preceding six months, and includes Customer indemnity for specified claims. It also excludes claims caused by provider wilful misconduct or gross negligence. Indemnity survival period: ' + survival + ' years.'],
    ['Dispute Resolution', `The parties first attempt good-faith discussions within ${discussion} days of written notice. If unresolved within ${arbitration} days, the source template provides for arbitration under India’s Arbitration and Conciliation Act, 1996, by a mutually appointed sole arbitrator; appointment institution: ${institution}. Venue and court jurisdiction are stated as Chennai, India.`],
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>Service Agreement · ${company}</title><style>body{font:14px/1.6 Arial,sans-serif;color:#17202b;max-width:850px;margin:32px auto;padding:0 24px}h1{text-align:center}h2{font-size:17px;margin:22px 0 6px}p{white-space:pre-wrap}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:48px;margin-top:54px}.line{margin-top:42px;border-top:1px solid #555;padding-top:6px}@media print{body{margin:0 auto;padding:0 12mm}}</style></head><body><h1>Service Agreement</h1><p>This Service Agreement (“Agreement”) is entered into on ${escapeHtml(date)} (“Effective Date”), by and between:</p><p>${provider}</p><p>and</p><p>${customer}, S/o. ${father}, aged ${age} years, representing ${company}, having its principal office at ${address}, hereinafter referred to as the Customer.</p><p>The parties agree to the following terms:</p><h2>1. Scope of Services</h2>${scope || '<p>__________</p>'}${sections.map(([title, text], index) => `<h2>${index + 2}. ${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p>`).join('')}<h2>10. Signatures</h2><p>By signing below, both parties acknowledge the terms of this Agreement and confirm they have authority to enter into it. The Agreement takes effect on the Effective Date once signed by both parties.</p><div class="signatures"><div><strong>For Sage GFX Solutions (Service Provider)</strong><div class="line">Name / Title</div><div class="line">Signature</div><div class="line">Date</div></div><div><strong>For the Customer</strong><div class="line">Name / Title</div><div class="line">Signature</div><div class="line">Date</div></div></div></body></html>`;
}

export default function AgreementEditor({ lead, proposal, onClose, onSave }) {
  const [data, setData] = useState({ ...fallback, ...(proposal.agreementData || {}) });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const quote = proposal.proposalData || {};
  const set = (key, value) => setData((current) => ({ ...current, [key]: value }));

  async function save() {
    setSaving(true);
    setError('');
    try {
      await onSave(proposal.id, {
        ...data,
        customerAge: data.customerAge === '' ? null : Number(data.customerAge),
        lateFeePercent: data.lateFeePercent === '' ? null : data.lateFeePercent,
        suspensionDays: data.suspensionDays === '' ? null : Number(data.suspensionDays),
        indemnitySurvivalYears: data.indemnitySurvivalYears === '' ? null : Number(data.indemnitySurvivalYears),
        discussionDays: data.discussionDays === '' ? null : Number(data.discussionDays),
        arbitrationDays: data.arbitrationDays === '' ? null : Number(data.arbitrationDays),
      });
    } catch (saveError) {
      setError(saveError.message || 'Could not save the agreement.');
    } finally {
      setSaving(false);
    }
  }

  function printAgreement() {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setError('Allow the print window, then try again.');
      return;
    }
    printWindow.opener = null;
    printWindow.document.open();
    printWindow.document.write(agreementMarkup(lead, proposal, data));
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }

  function shareAgreement(channel) {
    const company = quote.company || lead.company || lead.name;
    const message = `Hello ${quote.contactName || lead.contactPerson || lead.name}, please review the Sage GFX service agreement for ${company}. The agreement is ready to print or save as PDF; attach that PDF to this message for signature.`;
    if (channel === 'email') {
      const email = quote.email || lead.email;
      if (!email) { setError('Add a client email to this lead first.'); return; }
      window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Service agreement · ${company}`)}&body=${encodeURIComponent(message)}`;
      return;
    }
    let phone = String(quote.whatsapp || lead.whatsapp || lead.phone || '').replace(/\D/g, '');
    if (phone.length === 10) phone = `91${phone}`;
    if (phone.length < 10) { setError('Add a WhatsApp number to this lead first.'); return; }
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  }

  async function copyAgreement() {
    try {
      const html = agreementMarkup(lead, proposal, data);
      const text = new DOMParser().parseFromString(html, 'text/html').body.innerText;
      await navigator.clipboard.writeText(text);
      setError('Agreement text copied.');
    } catch {
      setError('Clipboard access was blocked by the browser.');
    }
  }

  return (
    <Modal
      title={`Service agreement · ${proposal.title}`}
      onClose={onClose}
      width={1080}
      className="proposal-builder-modal"
      footer={<><button type="button" className="btn" onClick={onClose}>Close</button><button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save agreement'}</button></>}
    >
      <p className="muted">This agreement is generated from the accepted proposal. Print or save it as a PDF, then attach it to your email or WhatsApp draft for signature.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="proposal-builder-grid">
        <div className="proposal-builder-fields">
          <section className="card"><h3>Agreement details</h3><div className="grid-2">
            <label className="field">Effective date<input className="input" type="date" value={data.effectiveDate || ''} onChange={(event) => set('effectiveDate', event.target.value)} /></label>
            <label className="field">Customer’s father’s name<input className="input" maxLength={150} value={data.customerFatherName || ''} onChange={(event) => set('customerFatherName', event.target.value)} /></label>
            <label className="field">Customer’s age<input className="input" type="number" min="0" max="120" value={data.customerAge ?? ''} onChange={(event) => set('customerAge', event.target.value)} /></label>
            <label className="field">Customer’s principal office address<textarea className="textarea" maxLength={2000} value={data.customerAddress || ''} onChange={(event) => set('customerAddress', event.target.value)} /></label>
          </div><label className="field">Scope and fees<textarea className="textarea" rows="5" maxLength={8000} value={data.scopeText || ''} onChange={(event) => set('scopeText', event.target.value)} /></label></section>
          <section className="card"><h3>Template terms to complete</h3><div className="grid-2">
            <label className="field">Late fee (% per month)<input className="input" type="number" min="0" max="100" step="0.01" value={data.lateFeePercent ?? ''} onChange={(event) => set('lateFeePercent', event.target.value)} /></label>
            <label className="field">Days before suspension<input className="input" type="number" min="0" max="365" value={data.suspensionDays ?? ''} onChange={(event) => set('suspensionDays', event.target.value)} /></label>
            <label className="field">Indemnity survival (years)<input className="input" type="number" min="0" max="100" value={data.indemnitySurvivalYears ?? ''} onChange={(event) => set('indemnitySurvivalYears', event.target.value)} /></label>
            <label className="field">Discussion within (days)<input className="input" type="number" min="0" max="365" value={data.discussionDays ?? ''} onChange={(event) => set('discussionDays', event.target.value)} /></label>
            <label className="field">Arbitration after (days)<input className="input" type="number" min="0" max="365" value={data.arbitrationDays ?? ''} onChange={(event) => set('arbitrationDays', event.target.value)} /></label>
            <label className="field">Arbitration institution<input className="input" maxLength={200} value={data.arbitrationInstitution || ''} onChange={(event) => set('arbitrationInstitution', event.target.value)} /></label>
          </div><label className="field">Service provider paragraph<textarea className="textarea" rows="3" maxLength={2000} value={data.serviceProviderParagraph || ''} onChange={(event) => set('serviceProviderParagraph', event.target.value)} /></label></section>
          <div className="proposal-share-actions"><button type="button" className="btn" onClick={printAgreement}><Printer size={15} /> Print / Save PDF</button><button type="button" className="btn" onClick={() => shareAgreement('email')}><Mail size={15} /> Email draft</button><button type="button" className="btn" onClick={() => shareAgreement('whatsapp')}><MessageCircle size={15} /> WhatsApp draft</button><button type="button" className="btn" onClick={copyAgreement}><Copy size={15} /> Copy full agreement</button></div>
        </div>
        <aside className="proposal-preview agreement-summary"><p className="eyebrow">Agreement preview</p><iframe className="agreement-preview-frame" title={`Agreement preview for ${quote.company || lead.company || lead.name}`} sandbox="" srcDoc={agreementMarkup(lead, proposal, data)} /></aside>
      </div>
    </Modal>
  );
}
