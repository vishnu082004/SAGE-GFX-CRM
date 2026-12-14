import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import reportsApi from '../services/reportsApi';
import { apiErrorMessage } from '../services/api';
import { currentMonth } from '../utils/format';
import Card from '../components/Card';
import {
  SERIES,
  AXIS,
  GRID,
  tooltipStyle,
} from '../components/charts/chartTheme';

/** Department delivery snapshot built from the same monthly task reports used by the CRM. */
export default function Reports() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const options = await reportsApi.options();
        const reports = await Promise.all(
          options.departments.map(async (department) => {
            const report = await reportsApi.get('department', {
              departmentId: department.id,
              month: currentMonth(),
            });
            const tasks = report.summary.tasks;
            const shortName =
              {
                'Social Media Marketing': 'SMM',
                'Search Engine Optimization': 'SEO',
                'Web Development': 'Web Dev',
                'Video Editing & Videography': 'Video',
              }[department.name] || department.name;
            return {
              name: shortName,
              completed: tasks.completed,
              active: tasks.pending + tasks.inProgress,
            };
          })
        );
        if (!cancelled) setRows(reports);
      } catch (err) {
        if (!cancelled)
          setError(
            apiErrorMessage(err, 'Could not load department delivery data')
          );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const exportCsv = () => {
    const csv = [
      ['Department', 'Completed', 'Active'],
      ...rows.map((r) => [r.name, r.completed, r.active]),
    ]
      .map((line) =>
        line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')
      )
      .join('\r\n');
    const url = URL.createObjectURL(
      new Blob([csv], { type: 'text/csv;charset=utf-8' })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'department-delivery.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="reference-report-page">
      <div className="page-head">
        <div>
          <h1>Reports &amp; Analytics</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            Executive summaries across tasks, projects, and department velocity
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={exportCsv}
          disabled={!rows.length}
        >
          <Download size={15} />
          Export CSV
        </button>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      <Card
        title="Department Delivery Comparison"
        className="reference-report-chart"
      >
        {loading ? (
          <div className="empty">Loading department delivery…</div>
        ) : rows.length === 0 ? (
          <div className="empty">No departments are available.</div>
        ) : (
          <div style={{ width: '100%', height: 320 }}>
            <ResponsiveContainer>
              <BarChart
                data={rows}
                margin={{ top: 12, right: 12, left: 8, bottom: 4 }}
                barGap={4}
              >
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="name" tick={AXIS} stroke={GRID} />
                <YAxis allowDecimals={false} tick={AXIS} stroke={GRID} />
                <Tooltip {...tooltipStyle} />
                <Bar
                  dataKey="completed"
                  name="Completed"
                  fill={SERIES.completed}
                  radius={[5, 5, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="active"
                  name="Active"
                  fill={SERIES.inProgress}
                  radius={[5, 5, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        {!loading && rows.length > 0 && (
          <div className="reference-chart-legend">
            <span>
              <i style={{ background: SERIES.completed }} />
              Completed
            </span>
            <span>
              <i style={{ background: SERIES.inProgress }} />
              Active
            </span>
          </div>
        )}
      </Card>
    </div>
  );
}
