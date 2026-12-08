async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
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
