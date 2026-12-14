import React from 'react';
import { ErrorState } from './States';

/**
 * Catches a crash while rendering a page so the sidebar and navigation stay
 * usable. The layout remounts it on navigation, which clears the error.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, componentStack: '' };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Visible in the browser console for support; nothing is sent anywhere.
    console.error('Page crashed', error, info?.componentStack);
    this.setState({ componentStack: info?.componentStack || '' });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card">
        <div className="page-error-boundary">
          <ErrorState
            title="This page could not be displayed"
            actions={
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => window.location.reload()}
                >
                  Reload page
                </button>
                <a className="btn" href="/">
                  Go to dashboard
                </a>
              </>
            }
          >
            An unexpected error occurred. Your data has not been changed. Try
            reloading; if it keeps happening, contact your administrator.
          </ErrorState>
          {import.meta.env.DEV && (
            <section
              className="page-error-details"
              aria-label="Development error details"
            >
              <strong>Development error</strong>
              <pre>{this.state.error?.message || String(this.state.error)}</pre>
              {this.state.componentStack && (
                <details>
                  <summary>Component stack</summary>
                  <pre>{this.state.componentStack}</pre>
                </details>
              )}
            </section>
          )}
        </div>
      </div>
    );
  }
}
