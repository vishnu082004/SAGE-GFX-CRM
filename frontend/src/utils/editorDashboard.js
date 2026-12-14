export function getOpenTaskCount(project) {
  const {
    remainingTaskCount,
    taskCount,
    completedTaskCount,
    taskStatusSummary,
  } = project;
  if (
    typeof remainingTaskCount === 'number' &&
    Number.isFinite(remainingTaskCount)
  ) {
    return Math.max(0, remainingTaskCount);
  }
  return Math.max(
    0,
    (taskCount || 0) -
      (completedTaskCount || 0) -
      (taskStatusSummary?.cancelled || 0)
  );
}

export function countOpenTasks(projects) {
  return projects.reduce(
    (total, project) => total + getOpenTaskCount(project),
    0
  );
}
