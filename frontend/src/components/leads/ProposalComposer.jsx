import React, { useEffect, useMemo, useState } from 'react';
import Modal from '../Modal';
import useMediaQuery from '../../hooks/useMediaQuery';

const DEFAULT_SERVICES = [
  { name: 'SEO (monthly)', price: 15000, unit: '/mo', selected: true },
  { name: 'Social media management', price: 20000, unit: '/mo', selected: true },
  { name: 'Google / Meta ads management', price: 15000, unit: '/mo', selected: false },
  { name: 'Content creation', price: 12000, unit: '/mo', selected: false },
  { name: 'Website design & development', price: 60000, unit: 'one-time', selected: false },
  { name: 'Mobile app development', price: 150000, unit: 'one-time', selected: false },
];

const money = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

export default function ProposalComposer({ lead, user, onClose, onSave }) {
  const [title, setTitle] = useState(
    `Digital marketing proposal for ${lead.company || lead.name}`
  );
  const [details, setDetails] = useState(() => {
    let savedSender = {};
    try {
      savedSender = JSON.parse(localStorage.getItem(`sagegfx-proposal-sender-${user?.id || 'default'}`) || '{}');
    } catch {
      savedSender = {};
    }
    return {
      contactName: lead.contactPerson || lead.name || '',
      company: lead.company || lead.name || '',
      email: lead.email || '',
      whatsapp: lead.whatsapp || lead.phone || '',
      industry: lead.industry || '',
      goals: lead.notes || '',
      timeline: '3 months',
      validDays: 15,
      discountPercent: 0,
      extraNote: '',
      senderName: savedSender.name || user?.name || '',
      senderPhone: savedSender.phone || user?.mobile || '',
      services: DEFAULT_SERVICES.map((item) => ({ ...item })),
    };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const compactPreview = useMediaQuery('(max-width: 900px)');
  const selected = details.services.filter((item) => item.selected);
  const subtotal = selected.reduce((total, item) => total + (Number(item.price) || 0), 0);
  const discount = Math.min(100, Math.max(0, Number(details.discountPercent) || 0));
  const amount = subtotal * (1 - discount / 100);
  const update = (field, value) => setDetails((current) => ({ ...current, [field]: value }));
  const totalLabel = useMemo(() => money(amount), [amount]);

  function updateService(index, patch) {
    setDetails((current) => ({
      ...current,
      services: current.services.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item
      ),
    }));
  }

  function selectServices(selectedValue) {
    setDetails((current) => ({
      ...current,
      services: current.services.map((item) => ({
        ...item,
        selected: selectedValue,
      })),
    }));
  }

  useEffect(() => {
    try {
      localStorage.setItem(
        `sagegfx-proposal-sender-${user?.id || 'default'}`,
        JSON.stringify({ name: details.senderName, phone: details.senderPhone })
      );
    } catch {
      // Proposal details remain usable when browser storage is unavailable.
    }
  }, [details.senderName, details.senderPhone, user?.id]);

  async function submit(event) {
    event.preventDefault();
    if (!selected.length) {
      setError('Select at least one service.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const proposalData = {
        ...details,
        validDays: Number(details.validDays),
        discountPercent: Number(details.discountPercent) || 0,
        services: details.services.map((service) => ({
          ...service,
          price: Number(service.price) || 0,
        })),
      };
      await onSave({
        title: title.trim(),
        amount: amount.toFixed(2),
        status: 'draft',
        deliveryChannel: 'email',
        notes: details.extraNote,
        proposalData,
      });
    } catch (saveError) {
      setError(saveError.message || 'Could not save the proposal.');
    } finally {
      setSaving(false);
    }
  }

  const previewPanel = (
    <aside className="proposal-preview" aria-label="Proposal preview">
      <div className="proposal-preview-heading">
        <div>
          <p className="eyebrow">Sage GFX Digital Solutions</p>
          <h2>{title || 'Proposal'}</h2>
        </div>
        <span className="proposal-draft-badge">Draft</span>
      </div>
      <p className="muted">
        Prepared for {details.company || 'your company'}
        {details.industry ? ` · ${details.industry}` : ''}
      </p>
      <p>Dear {details.contactName || 'Client'},</p>
      {details.goals && (
        <>
          <h3>Your goals</h3>
          <p>{details.goals}</p>
        </>
      )}
      <h3>Scope and investment</h3>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Service</th><th>Fee</th></tr></thead>
          <tbody>
            {selected.map((service, index) => (
              <tr key={`${service.name}-${index}`}>
                <td>{service.name}</td>
                <td>{money(service.price)} {service.unit}</td>
              </tr>
            ))}
            {!selected.length && (
              <tr><td colSpan="2">Select a service to add it to the proposal.</td></tr>
            )}
            {discount > 0 && (
              <tr><td>Discount ({discount}%)</td><td>−{money(subtotal * discount / 100)}</td></tr>
            )}
            <tr className="proposal-preview-total"><th>Total</th><th>{totalLabel}</th></tr>
          </tbody>
        </table>
      </div>
      <h3>Timeline</h3>
      <p>{details.timeline || 'To be discussed'} from kickoff.</p>
      {details.extraNote && <><h3>Notes</h3><p>{details.extraNote}</p></>}
      <p className="muted">
        Valid for {details.validDays || 15} days. Fees exclude applicable taxes and ad spend.
      </p>
      <p>
        Warm regards,<br />
        <strong>{details.senderName || 'Sage GFX'}</strong><br />
        Sage GFX Digital Solutions{details.senderPhone ? <><br />{details.senderPhone}</> : null}
      </p>
    </aside>
  );

  return (
    <Modal
      title={`Build proposal · ${lead.company || lead.name}`}
      onClose={onClose}
      width={1200}
      className="proposal-builder-modal"
      footer={
        <>
          <div className="proposal-builder-footer-total">
            <span>Draft total</span>
            <strong>{totalLabel}</strong>
          </div>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="proposal-builder-form" className="btn btn-primary" disabled={saving || !selected.length}>
            {saving ? 'Saving…' : 'Save draft'}
          </button>
        </>
      }
    >
      <form id="proposal-builder-form" onSubmit={submit}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="proposal-builder-intro">
          <div>
            <p className="eyebrow">New proposal</p>
            <p>Set the scope and pricing. The preview updates as you edit.</p>
          </div>
          <span className="proposal-selected-count">
            {selected.length} {selected.length === 1 ? 'service' : 'services'} selected
          </span>
        </div>
        <div className="proposal-builder-grid">
          <div className="proposal-builder-fields">
            <section className="card">
              <div className="proposal-builder-section-heading">
                <div><h3>Client and proposal</h3><p>Who this offer is for and what they need.</p></div>
                <span>01</span>
              </div>
              <div className="grid-2">
                <label className="field">Proposal title<input className="input" required maxLength={150} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
                <label className="field">Contact name<input className="input" maxLength={100} value={details.contactName} onChange={(event) => update('contactName', event.target.value)} /></label>
                <label className="field">Company<input className="input" maxLength={150} value={details.company} onChange={(event) => update('company', event.target.value)} /></label>
                <label className="field">Industry<input className="input" maxLength={100} value={details.industry} onChange={(event) => update('industry', event.target.value)} /></label>
                <label className="field">Client email<input className="input" type="email" value={details.email} onChange={(event) => update('email', event.target.value)} /></label>
                <label className="field">WhatsApp number<input className="input" maxLength={30} placeholder="Country code and number" value={details.whatsapp} onChange={(event) => update('whatsapp', event.target.value)} /></label>
                <label className="field">Timeline<input className="input" maxLength={250} value={details.timeline} onChange={(event) => update('timeline', event.target.value)} /></label>
                <label className="field">Valid for (days)<input className="input" type="number" min="1" max="365" required value={details.validDays} onChange={(event) => update('validDays', event.target.value)} /></label>
              </div>
              <label className="field">Goals / pain points<textarea className="textarea" maxLength={3000} value={details.goals} onChange={(event) => update('goals', event.target.value)} /></label>
            </section>

            <section className="card">
              <div className="proposal-builder-section-heading">
                <div><h3>Services and pricing</h3><p>Choose services and set the quoted INR price.</p></div>
                <span>02</span>
              </div>
              <div className="proposal-service-actions">
                <span>{selected.length} selected · Subtotal {money(subtotal)}</span>
                <div>
                  <button type="button" className="btn btn-sm" onClick={() => selectServices(true)}>Select all</button>
                  <button type="button" className="btn btn-sm" onClick={() => selectServices(false)}>Clear</button>
                </div>
              </div>
              <div className="proposal-service-list">
                {details.services.map((service, index) => (
                  <div className="proposal-service-row" key={service.name}>
                    <label className="proposal-service-choice">
                      <input
                        type="checkbox"
                        checked={service.selected}
                        onChange={(event) => updateService(index, { selected: event.target.checked })}
                      />
                      <span>{service.name}<small>{service.unit === '/mo' ? 'Recurring monthly' : 'One-time fee'}</small></span>
                    </label>
                    <label className="proposal-price-field">
                      <span className="sr-only">{service.name} price in INR</span>
                      <input className="input" type="number" min="0" max="9999999999.99" step="0.01" value={service.price} onChange={(event) => updateService(index, { price: event.target.value })} />
                    </label>
                  </div>
                ))}
              </div>
              <div className="grid-2">
                <label className="field">Discount (%)<input className="input" type="number" min="0" max="100" step="0.01" value={details.discountPercent} onChange={(event) => update('discountPercent', event.target.value)} /><span className="field-hint">Optional. Enter 0 for no discount.</span></label>
                <label className="field">Extra note<textarea className="textarea" maxLength={3000} value={details.extraNote} onChange={(event) => update('extraNote', event.target.value)} /></label>
                <details className="proposal-sender-details">
                  <summary>Sender details <span>Saved on this device</span></summary>
                  <div className="grid-2">
                    <label className="field">Prepared by<input className="input" maxLength={100} value={details.senderName} onChange={(event) => update('senderName', event.target.value)} /></label>
                    <label className="field">Contact phone<input className="input" maxLength={30} value={details.senderPhone} onChange={(event) => update('senderPhone', event.target.value)} /></label>
                  </div>
                </details>
              </div>
            </section>
          </div>

          {compactPreview ? (
            <details className="proposal-preview-disclosure">
              <summary>Live preview <strong>{totalLabel}</strong></summary>
              {previewPanel}
            </details>
          ) : previewPanel}
        </div>
      </form>
    </Modal>
  );
}
