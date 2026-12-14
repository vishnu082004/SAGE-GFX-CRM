import React from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import markUrl from '../assets/brand/sage-gfx-mark.png';
import logoLightUrl from '../assets/brand/sage-gfx-logo-light.png';
import logoDarkUrl from '../assets/brand/sage-gfx-logo-dark.png';

/** The Sage GFX infinity mark (transparent PNG). Decorative: the name is always next to it. */
export function BrandMark({ className = '' }) {
  return (
    <img
      src={markUrl}
      className={`brand-mark ${className}`}
      alt=""
      aria-hidden="true"
      draggable="false"
    />
  );
}

/**
 * Full Sage GFX logo (mark, name, "Digital Solutions"). `onDark` picks the
 * white-lettering version for dark backgrounds, otherwise black lettering.
 */
export function BrandLogo({ onDark = false, className = '', width }) {
  return (
    <img
      src={onDark ? logoLightUrl : logoDarkUrl}
      className={`brand-logo ${className}`}
      alt="Sage GFX — Digital Solutions"
      width={width}
      draggable="false"
    />
  );
}

export function Spinner({ large = false }) {
  return (
    <span
      className={`spinner${large ? ' spinner-lg' : ''}`}
      aria-hidden="true"
    />
  );
}

/** Inline "Loading…" with a spinner; `block` centres it in its own area. */
export function Loading({ label = 'Loading…', block = false }) {
  const inner = (
    <span className="loading" role="status">
      <Spinner />
      {label}
    </span>
  );
  return block ? <div className="loading-block">{inner}</div> : inner;
}

/** Full-screen branded loader for app start-up. */
export function PageLoader({ label = 'Loading SAGE CRM…' }) {
  return (
    <div className="page-loader" role="status">
      <div className="page-loader-inner">
        <BrandMark />
        <span>{label}</span>
      </div>
    </div>
  );
}

/** Empty or error message with an optional icon and actions. */
export function StateMessage({
  icon: Icon = Inbox,
  title,
  titleAs: Title = 'p',
  children,
  actions,
  tone = 'default',
}) {
  return (
    <div className="state" role={tone === 'danger' ? 'alert' : undefined}>
      <div className={`state-icon${tone === 'danger' ? ' danger' : ''}`}>
        <Icon size={24} aria-hidden="true" />
      </div>
      {title && <Title className="state-title">{title}</Title>}
      {children && <p className="state-text">{children}</p>}
      {actions && <div className="state-actions">{actions}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  children,
  actions,
}) {
  return (
    <StateMessage
      icon={AlertTriangle}
      tone="danger"
      title={title}
      actions={actions}
    >
      {children}
    </StateMessage>
  );
}
