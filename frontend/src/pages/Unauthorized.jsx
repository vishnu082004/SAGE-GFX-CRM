import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { StateMessage } from '../components/States';

/** Shown when a signed-in user reaches a route their role does not cover. */
export default function Unauthorized() {
  return (
    <div className="card" style={{ maxWidth: 560, margin: '40px auto 0' }}>
      <StateMessage
        icon={ShieldAlert}
        tone="danger"
        title="Access denied"
        titleAs="h1"
        actions={
          <Link to="/" className="btn btn-primary">
            Back to dashboard
          </Link>
        }
      >
        Your account does not have permission to view this page. If you believe
        this is a mistake, contact your administrator.
      </StateMessage>
    </div>
  );
}
