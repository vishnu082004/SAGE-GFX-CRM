import React, { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import attendanceApi from '../services/attendanceApi';
import AttendanceMonth from '../components/AttendanceMonth';

/** Admin: one employee's attendance history, with missed-logout correction. */
export default function EmployeeAttendance() {
  const { id } = useParams();
  const [user, setUser] = useState(null);

  const fetchMonth = useCallback(
    (month) => attendanceApi.userMonth(id, month),
    [id]
  );
  const onLoaded = useCallback((result) => setUser(result.user), []);

  return (
    <div>
      <div className="breadcrumb">
        <Link to="/attendance">← Attendance</Link>
      </div>
      <div className="page-head">
        <div>
          <h1>{user ? user.name : 'Employee'} — attendance</h1>
          {user && (
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
              {[user.employeeCode, user.designation, user.department?.name]
                .filter(Boolean)
                .join(' · ')}
              {user.status !== 'active' && ' · Inactive'}
            </p>
          )}
        </div>
      </div>

      <AttendanceMonth fetchMonth={fetchMonth} onLoaded={onLoaded} canCorrect />
    </div>
  );
}
