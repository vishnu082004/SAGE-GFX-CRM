import React, { useEffect, useState } from 'react';

import attendanceApi from '../services/attendanceApi';
import { ATTENDANCE_STATUS } from '../constants/labels';
import { formatMinutes, formatTime } from '../utils/format';
import Pill from '../components/Pill';
import Card from '../components/Card';
import AttendanceMonth from '../components/AttendanceMonth';

/**
 * Employee attendance summary. Attendance is recorded automatically from login
 * and logout; this page only shows it.
 */
export default function MyAttendance() {
  const [today, setToday] = useState(null);

  useEffect(() => {
    attendanceApi.myToday().then(setToday).catch(() => {});
  }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My attendance</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            Recorded automatically when you log in and log out. Always use <strong>Log out</strong> when you finish,
            or the session is closed at your last activity and flagged as a missed logout.
          </p>
        </div>
      </div>

      {today && (
        <Card title="Today" className="mb-16">
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
            <Pill map={ATTENDANCE_STATUS} value={today.status} />
            <span><span className="muted">First login </span>{formatTime(today.firstLoginAt)}</span>
            <span><span className="muted">Worked so far </span><strong>{formatMinutes(today.workedMinutes)}</strong></span>
            <span><span className="muted">Sessions </span>{today.sessionCount}</span>
          </div>
        </Card>
      )}

      <AttendanceMonth fetchMonth={attendanceApi.myMonth} />
    </div>
  );
}
