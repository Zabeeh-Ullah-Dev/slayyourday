/**
 * API client. Every visitor gets their own anonymous workspace: an id kept
 * in localStorage and sent as X-Workspace-Id, so goals, plan, focus
 * sessions and quizzes are private to this browser and persist in MongoDB
 * across reloads. A first visit is seeded with sample study data.
 */
const WORKSPACE_KEY = 'slayyourday-workspace-id';

function workspaceId() {
  try {
    let id = localStorage.getItem(WORKSPACE_KEY);
    if (!id) {
      const random =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, '')
          : Math.random().toString(36).slice(2) + Date.now().toString(36);
      id = `ws_${random}`.slice(0, 64);
      localStorage.setItem(WORKSPACE_KEY, id);
    }
    return id;
  } catch {
    return null; // storage blocked: server falls back to the shared workspace
  }
}

/** Start over with a fresh, freshly seeded workspace. */
export function resetWorkspace() {
  try {
    localStorage.removeItem(WORKSPACE_KEY);
  } catch {
    // ignore: reload still shows the current workspace
  }
  window.location.reload();
}

async function request(url, options = {}) {
  const ws = workspaceId();
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(ws ? { 'X-Workspace-Id': ws } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const studyApi = {
  getState: () => request('/api/state'),
  createGoal: (body) => request('/api/goals', { method: 'POST', body: JSON.stringify(body) }),
  updateGoal: (id, body) => request(`/api/goals/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  toggleGoal: (id) => request(`/api/goals/${id}/toggle`, { method: 'PATCH' }),
  deleteGoal: (id) => request(`/api/goals/${id}`, { method: 'DELETE' }),
  generatePlan: (body) => request('/api/ai-plan', { method: 'POST', body: JSON.stringify(body) }),
  adaptPlan: () => request('/api/ai/adapt-plan', { method: 'POST' }),
  togglePlanTask: (taskId) => request(`/api/plan/tasks/${taskId}/toggle`, { method: 'PATCH' }),
  syncPlanToday: () => request('/api/plan/sync-today', { method: 'POST' }),
  addReviewTask: (body) => request('/api/plan/add-review-task', { method: 'POST', body: JSON.stringify(body) }),
  submitFocusCheckin: (body) => request('/api/focus/checkin', { method: 'POST', body: JSON.stringify(body) }),
  generateQuiz: (body) => request('/api/quiz/generate', { method: 'POST', body: JSON.stringify(body) }),
  submitQuiz: (id, answers) => request(`/api/quiz/${id}/submit`, { method: 'POST', body: JSON.stringify({ answers }) }),
};
