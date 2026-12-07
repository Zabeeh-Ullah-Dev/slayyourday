import { useEffect, useMemo, useRef, useState } from 'react';

const SUBJECTS = ['Math', 'Programming', 'English', 'Science', 'Other'];
const SUBJECT_EMOJI = { Math: '🧮', Programming: '💻', English: '📖', Science: '🔬', Other: '✨' };

const todayStr = (d = new Date()) => d.toISOString().slice(0, 10);
const pointsFor = (g) => (g.completed ? 10 + Math.floor((g.minutes || 0) / 10) : 0);

/** Same stats logic as the Express backend, so both storages agree. */
function computeStats(goals) {
  const today = todayStr();
  const todays = goals.filter((g) => g.createdDate === today);
  const totalPoints = goals.reduce((s, g) => s + pointsFor(g), 0);
  const completedCount = goals.filter((g) => g.completed).length;
  const doneDays = new Set(
    goals.filter((g) => g.completed && g.completedDate).map((g) => g.completedDate)
  );
  let streak = 0;
  const cursor = new Date();
  if (!doneDays.has(todayStr(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (doneDays.has(todayStr(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  const weekly = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const day = todayStr(d);
    const dayGoals = goals.filter((g) => g.completedDate === day);
    weekly.push({
      date: day,
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      points: dayGoals.reduce((s, g) => s + pointsFor(g), 0),
      completed: dayGoals.length,
    });
  }
  return {
    today, totalPoints, completedCount, totalGoals: goals.length, streak, todays,
    weekly, maxPoints: Math.max(10, ...weekly.map((w) => w.points)),
  };
}

// ---------- Storage 1: backend API — Vercel Serverless Functions on the live
// site (same-origin /api/*), Express in local dev. Same endpoints either way. ----------
const serverApi = {
  async goals(params = '') {
    const r = await fetch('/api/goals' + params);
    if (!r.ok) throw new Error('Could not load goals');
    return r.json();
  },
  async stats() {
    const r = await fetch('/api/stats');
    if (!r.ok) throw new Error('Could not load stats');
    return r.json();
  },
  async create(body) {
    const r = await fetch('/api/goals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error((await r.json()).error || 'Could not add goal');
    return r.json();
  },
  async update(id, body) {
    const r = await fetch('/api/goals/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('Could not update goal');
    return r.json();
  },
  async toggle(id) {
    const r = await fetch('/api/goals/' + id + '/toggle', { method: 'PATCH' });
    if (!r.ok) throw new Error('Could not update goal');
    return r.json();
  },
  async remove(id) {
    const r = await fetch('/api/goals/' + id, { method: 'DELETE' });
    if (!r.ok) throw new Error('Could not delete goal');
  },
};

// ---------- Storage 2: localStorage (demo mode — no backend / no database) ----------
const LS_KEY = 'slayyourday-goals-v1';
const localApi = {
  load() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; }
  },
  save(goals) { localStorage.setItem(LS_KEY, JSON.stringify(goals)); },
  async goals() { return this.load(); },
  async stats() { return computeStats(this.load()); },
  async create(body) {
    const goal = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      subject: String(body.subject).trim(), task: String(body.task).trim(),
      minutes: Number(body.minutes), completed: false,
      createdDate: todayStr(), completedDate: null,
    };
    const goals = this.load();
    goals.unshift(goal);
    this.save(goals);
    return goal;
  },
  async update(id, body) {
    const goals = this.load();
    const goal = goals.find((g) => g.id === id);
    if (!goal) throw new Error('Goal not found.');
    if (body.subject) goal.subject = String(body.subject).trim();
    if (body.task) goal.task = String(body.task).trim();
    if (body.minutes) goal.minutes = Number(body.minutes);
    this.save(goals);
    return goal;
  },
  async toggle(id) {
    const goals = this.load();
    const goal = goals.find((g) => g.id === id);
    if (!goal) throw new Error('Goal not found.');
    goal.completed = !goal.completed;
    goal.completedDate = goal.completed ? todayStr() : null;
    this.save(goals);
    return goal;
  },
  async remove(id) { this.save(this.load().filter((g) => g.id !== id)); },
};

export default function App() {
  const [goals, setGoals] = useState([]);
  const [stats, setStats] = useState(null);
  const [subject, setSubject] = useState('Programming');
  const [task, setTask] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [filter, setFilter] = useState('All');
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('server'); // 'server' | 'local'
  const modeRef = useRef('server');
  const api = () => (modeRef.current === 'local' ? localApi : serverApi);

  const refresh = async () => {
    try {
      const [g, s] = await Promise.all([api().goals(), api().stats()]);
      setGoals(g);
      setStats(s);
      setError('');
    } catch (e) {
      // Backend disappeared mid-session — fall back to localStorage and retry.
      if (modeRef.current === 'server') {
        modeRef.current = 'local';
        setMode('local');
        const [g, s] = await Promise.all([localApi.goals(), localApi.stats()]);
        setGoals(g);
        setStats(s);
        setError('');
      } else {
        setError(e.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Detect the backend once on load (2.5s timeout). The same-origin
    // /api/* is served by Vercel Serverless Functions when deployed, or by
    // the Express server in local dev. If there is no backend — or the
    // serverless backend reports storage "none" (no MONGODB_URI set) — we
    // switch to localStorage demo mode.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    fetch('/api/health', { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error('no backend');
        const data = await r.json().catch(() => ({}));
        if (data.storage === 'none') throw new Error('no database');
      })
      .catch(() => { modeRef.current = 'local'; setMode('local'); })
      .finally(() => { clearTimeout(timer); refresh(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api().update(editing.id, { subject, task, minutes });
        flash('Goal updated ✏️');
        setEditing(null);
      } else {
        await api().create({ subject, task, minutes });
        flash('Goal added — go slay it! 🔥');
      }
      setTask('');
      setMinutes(30);
      refresh();
    } catch (err) { setError(err.message); }
  };

  const toggle = async (g) => {
    const updated = await api().toggle(g.id);
    if (updated.completed) flash(`+${pointsFor(updated)} points! You slayed "${updated.task}" 🎉`);
    refresh();
  };

  const startEdit = (g) => {
    setEditing(g);
    setSubject(g.subject);
    setTask(g.task);
    setMinutes(g.minutes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const todays = useMemo(() => goals.filter((g) => g.createdDate === (stats?.today || '')), [goals, stats]);
  const shown = useMemo(
    () => todays.filter((g) => filter === 'All' || g.subject === filter),
    [todays, filter]
  );
  const doneToday = todays.filter((g) => g.completed).length;
  const todayProgress = todays.length ? Math.round((doneToday / todays.length) * 100) : 0;
  const minutesDone = todays.filter((g) => g.completed).reduce((s, g) => s + g.minutes, 0);
  const minutesTarget = todays.reduce((s, g) => s + g.minutes, 0);

  return (
    <div className="page">
      <header className="hero">
        <div>
          <h1>🔥 SlayYourDay</h1>
          <p className="tagline">Set a study goal. Check it off. Earn points. Keep the streak alive.</p>
        </div>
        <div className="hero-badge">Beginner friendly • No sign-up • Free</div>
      </header>

      {mode === 'local' && (
        <div className="demo-banner">💾 Demo mode — no live backend detected, so your goals are saved in this browser (localStorage). Add a MONGODB_URI in Vercel (see README) to switch on the persistent serverless backend, or run the Express backend locally to use the server + MongoDB instead.</div>
      )}
      {toast && <div className="toast">{toast}</div>}
      {error && <div className="error">{error}</div>}
      {loading && <p className="muted">Loading your goals…</p>}

      {stats && (
        <section className="stats">
          <div className="stat-card points"><span className="stat-label">Total points</span><span className="stat-value">⭐ {stats.totalPoints}</span><span className="stat-sub">{stats.completedCount} goals slayed overall</span></div>
          <div className="stat-card streak"><span className="stat-label">Current streak</span><span className="stat-value">🔥 {stats.streak} {stats.streak === 1 ? 'day' : 'days'}</span><span className="stat-sub">Complete a goal every day to keep it going</span></div>
          <div className="stat-card today"><span className="stat-label">Today</span><span className="stat-value">{doneToday}/{todays.length} done</span><span className="stat-sub">{minutesDone} of {minutesTarget} minutes studied</span></div>
          <div className="stat-card progress-card">
            <span className="stat-label">Today's progress — {todayProgress}%</span>
            <div className="progress"><div className="progress-fill" style={{ width: todayProgress + '%' }} /></div>
            <span className="stat-sub">Every completed goal earns 10 points + 1 point per 10 minutes.</span>
          </div>
        </section>
      )}

      <main className="grid">
        <section className="card form-card">
          <h2>{editing ? '✏️ Edit goal' : '➕ Add a daily study goal'}</h2>
          <form onSubmit={submit}>
            <label>Subject
              <select value={subject} onChange={(e) => setSubject(e.target.value)}>
                {SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_EMOJI[s]} {s}</option>)}
              </select>
            </label>
            <label>What will you study?
              <input value={task} onChange={(e) => setTask(e.target.value)} placeholder="e.g. Revise React hooks" required maxLength={120} />
            </label>
            <label>Minutes target
              <input type="number" min="5" max="480" step="5" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} required />
            </label>
            <button className="btn-primary" type="submit">{editing ? 'Save changes' : 'Add goal'}</button>
            {editing && <button className="btn-ghost" type="button" onClick={() => { setEditing(null); setTask(''); }}>Cancel edit</button>}
          </form>
          <p className="hint">💡 Tip: small goals win streaks. Start with 25–30 minutes.</p>
        </section>

        <section className="card goals-card">
          <div className="goals-head">
            <h2>📋 Today's goals</h2>
            <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by subject">
              <option value="All">All subjects</option>
              {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          {shown.length === 0 ? (
            <p className="muted">No goals here yet. Add your first goal and slay your day! 🚀</p>
          ) : (
            <ul className="goal-list">
              {shown.map((g) => (
                <li key={g.id} className={g.completed ? 'goal done' : 'goal'}>
                  <button className="check" onClick={() => toggle(g)} aria-label={g.completed ? 'Mark as not done' : 'Mark as done'}>
                    {g.completed ? '✅' : '⬜'}
                  </button>
                  <div className="goal-body">
                    <span className="goal-task">{g.task}</span>
                    <span className="goal-meta">{SUBJECT_EMOJI[g.subject] || '✨'} {g.subject} • ⏱ {g.minutes} min • {g.completed ? `+${pointsFor(g)} pts` : `${pointsFor({ ...g, completed: true })} pts when done`}</span>
                    <div className="goal-bar"><div style={{ width: g.completed ? '100%' : '0%' }} /></div>
                  </div>
                  <div className="goal-actions">
                    <button onClick={() => startEdit(g)} aria-label="Edit goal">✏️</button>
                    <button onClick={async () => { await api().remove(g.id); flash('Goal deleted'); refresh(); }} aria-label="Delete goal">🗑️</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card chart-card">
          <h2>📊 This week</h2>
          <p className="muted">Points earned each day — complete goals to grow your bars.</p>
          <div className="chart">
            {stats?.weekly.map((d) => (
              <div key={d.date} className="bar-col">
                <span className="bar-value">{d.points}</span>
                <div className="bar-track"><div className="bar-fill" style={{ height: Math.max(d.points ? 8 : 2, (d.points / (stats.maxPoints || 10)) * 100) + '%' }} title={`${d.date}: ${d.points} points, ${d.completed} goals`} /></div>
                <span className="bar-label">{d.label}</span>
              </div>
            ))}
          </div>
          <p className="hint">🔥 Streak rule: finish at least one goal on consecutive days. Miss a day and the streak restarts — that's the game.</p>
        </section>
      </main>

      <footer className="footer">
        <p>SlayYourDay — built for SLAY HACKS 2026 by Zabeeh Ullah • React + Express + MongoDB • On Vercel the backend runs as Serverless Functions (add MONGODB_URI for persistent data, otherwise demo mode with localStorage).</p>
      </footer>
    </div>
  );
}
