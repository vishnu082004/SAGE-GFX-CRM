import assert from 'node:assert/strict';
import { countOpenTasks, getOpenTaskCount } from '../src/utils/editorDashboard.js';

const projects = [
  {
    taskCount: 6,
    completedTaskCount: 1,
    remainingTaskCount: 5,
    taskStatusSummary: { to_do: 1, in_progress: 1, waiting: 1, pending_approval: 1, revision_required: 1, completed: 1, cancelled: 0 },
  },
  {
    taskCount: 5,
    completedTaskCount: 2,
    taskStatusSummary: { to_do: 1, in_progress: 1, completed: 2, cancelled: 1 },
  },
];

assert.equal(getOpenTaskCount(projects[0]), 5);
assert.equal(getOpenTaskCount(projects[1]), 2);
assert.equal(countOpenTasks(projects), 7);
console.log('PASS - editor open-task totals include active, review, and revision work');
