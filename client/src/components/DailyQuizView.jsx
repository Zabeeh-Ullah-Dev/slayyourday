import { useMemo, useState } from 'react';
import { Check, Plus, RefreshCw, X } from 'lucide-react';

const LETTERS = ['A', 'B', 'C', 'D'];

export default function DailyQuizView({
  goals,
  activePlan,
  quizzes,
  todayDate,
  onGenerateQuiz,
  onSubmitQuiz,
  onAddReviewTopic,
}) {
  const [activeQuiz, setActiveQuiz] = useState(
    () => quizzes.find((q) => !q.completed) || null
  );
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [generating, setGenerating] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState('');
  const [addedTopics, setAddedTopics] = useState({});

  const availableTopics = useMemo(() => {
    const completedToday = goals
      .filter((g) => g.createdDate === todayDate && g.completed)
      .map((g) => g.task);
    const allToday = goals.filter((g) => g.createdDate === todayDate).map((g) => g.task);
    const planToday =
      activePlan?.days?.find((d) => d.date === todayDate)?.tasks?.map((t) => t.text) || [];
    return Array.from(
      new Set(completedToday.length > 0 ? [...completedToday, ...planToday] : [...allToday, ...planToday])
    ).slice(0, 5);
  }, [goals, activePlan, todayDate]);

  const quizSubject =
    activePlan?.subject ||
    goals.find((g) => g.createdDate === todayDate)?.subject ||
    'Programming';

  const handleGenerate = async () => {
    setGenerating(true);
    setError('');
    try {
      const res = await onGenerateQuiz({
        subject: quizSubject,
        topics: availableTopics,
      });
      setActiveQuiz(res.quiz);
      setSelectedAnswers({});
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const selectOption = (qIndex, optionIndex) => {
    if (activeQuiz?.completed) return;
    setSelectedAnswers((prev) => ({ ...prev, [qIndex]: optionIndex }));
  };

  const allAnswered =
    activeQuiz &&
    activeQuiz.questions.length > 0 &&
    activeQuiz.questions.every((_, idx) => typeof selectedAnswers[idx] === 'number');

  const handleGrade = async () => {
    if (!activeQuiz || !allAnswered || grading) return;
    setGrading(true);
    setError('');
    try {
      const answersArray = activeQuiz.questions.map((_, idx) => selectedAnswers[idx]);
      const res = await onSubmitQuiz(activeQuiz.id, answersArray);
      setActiveQuiz(res.quiz);
    } catch (err) {
      setError(err.message);
    } finally {
      setGrading(false);
    }
  };

  const handleReinforce = async (topic) => {
    try {
      await onAddReviewTopic({ topic, subject: activeQuiz?.subject || quizSubject });
      setAddedTopics((prev) => ({ ...prev, [topic]: true }));
    } catch (err) {
      setError(err.message);
    }
  };

  const completedHistory = quizzes.filter((q) => q.completed);

  return (
    <div className="workspace-stack">
      <section className="page-intro row-between">
        <div>
          <h1 className="page-title">Daily 3-question quiz</h1>
          <p className="page-subtitle">
            Close the learning loop: test recall directly on today&apos;s studied tasks and reinforce any gaps tomorrow.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary btn-inline"
          onClick={handleGenerate}
          disabled={generating || availableTopics.length === 0}
        >
          <RefreshCw size={15} className={generating ? 'spin' : ''} aria-hidden="true" />
          <span>{generating ? 'Drafting 3 questions…' : activeQuiz ? 'New 3-question quiz' : 'Generate 3-question quiz'}</span>
        </button>
      </section>

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {/* Source Topics Preview */}
      <section className="card">
        <span className="eyebrow">Quiz coverage · {quizSubject}</span>
        <h2>Drawn from today&apos;s plan &amp; goals</h2>
        {availableTopics.length === 0 ? (
          <p className="section-sub">
            Add at least one study goal or active plan task first so the quiz knows what to test.
          </p>
        ) : (
          <ul className="plain-list compact-top">
            {availableTopics.map((topic, idx) => (
              <li key={idx}>
                <span className="step-index">0{idx + 1}</span>
                <span>{topic}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Active Quiz Paper or Ready State */}
      {!activeQuiz ? (
        <section className="card">
          <span className="eyebrow">How the daily test works</span>
          <h2>Ready for your 3-question retrieval check</h2>
          <p className="section-sub">
            Testing yourself right after studying locks concepts into long-term memory faster than rereading notes.
          </p>
          <div className="loop-steps">
            <div className="loop-step">
              <span className="step-index">01</span>
              <h3>3 targeted questions</h3>
              <p className="loop-desc">
                Generated directly from the exact tasks you worked on today — never generic trivia.
              </p>
            </div>
            <div className="loop-step">
              <span className="step-index">02</span>
              <h3>Instant explanations</h3>
              <p className="loop-desc">
                Earn +5 mastery points per correct answer with a concise explanation for every choice.
              </p>
            </div>
            <div className="loop-step">
              <span className="step-index">03</span>
              <h3>Feed gaps to tomorrow</h3>
              <p className="loop-desc">
                Send any missed concept straight into tomorrow&apos;s AI Coach review schedule in one click.
              </p>
            </div>
          </div>
        </section>
      ) : (
        <section className="card quiz-sheet" aria-label="Active 3-question quiz">
          <div className="section-head">
            <div>
              <span className="eyebrow">
                {activeQuiz.completed
                  ? `Completed · Score ${activeQuiz.score}/${activeQuiz.total} · +${activeQuiz.bonusPoints} pts`
                  : `${activeQuiz.questions.length} conceptual checks · +5 pts each`}
              </span>
              <h2>{activeQuiz.completed ? 'Quiz breakdown' : 'Check your understanding'}</h2>
            </div>
          </div>

          <ol className="quiz-list">
            {activeQuiz.questions.map((q, qIdx) => {
              const chosen = activeQuiz.completed
                ? activeQuiz.answers[qIdx]
                : selectedAnswers[qIdx];
              const isCorrect = activeQuiz.completed && chosen === q.correctIndex;
              return (
                <li key={q.id} className="quiz-item">
                  <div className="quiz-q-head">
                    <span className="plan-day-num">
                      Question {qIdx + 1} · {q.topic}
                    </span>
                    {activeQuiz.completed && (
                      <span className={isCorrect ? 'grade-label correct' : 'grade-label wrong'}>
                        {isCorrect ? (
                          <>
                            <Check size={14} aria-hidden="true" />
                            <span>Correct</span>
                          </>
                        ) : (
                          <>
                            <X size={14} aria-hidden="true" />
                            <span>Review needed</span>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <p className="quiz-question-text">{q.question}</p>
                  <div className="quiz-options" role="radiogroup" aria-label={`Options for question ${qIdx + 1}`}>
                    {q.options.map((opt, oIdx) => {
                      const isSelected = chosen === oIdx;
                      const showRight = activeQuiz.completed && oIdx === q.correctIndex;
                      const showWrong =
                        activeQuiz.completed && isSelected && oIdx !== q.correctIndex;
                      let stateClass = '';
                      if (showRight) stateClass = 'is-correct';
                      else if (showWrong) stateClass = 'is-wrong';
                      else if (isSelected) stateClass = 'is-selected';

                      return (
                        <button
                          key={oIdx}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          disabled={activeQuiz.completed}
                          className={`quiz-option ${stateClass}`}
                          onClick={() => selectOption(qIdx, oIdx)}
                        >
                          <span className="option-letter">{LETTERS[oIdx]}</span>
                          <span className="option-text">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                  {activeQuiz.completed && (
                    <p className="quiz-explanation">
                      <strong>Explanation:</strong> {q.explanation}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>

          {!activeQuiz.completed ? (
            <div className="form-actions">
              <button
                type="button"
                className="btn-primary btn-inline"
                disabled={!allAnswered || grading}
                onClick={handleGrade}
              >
                {grading ? 'Scoring quiz…' : 'Check answers'}
              </button>
              <span className="meta-inline">
                {Object.keys(selectedAnswers).length} of {activeQuiz.questions.length} answered
              </span>
            </div>
          ) : (
            <div className="quiz-summary-box" role="status">
              <div className="quiz-summary-row">
                <div>
                  <strong>
                    Final score: {activeQuiz.score} of {activeQuiz.total} (+{activeQuiz.bonusPoints} mastery pts)
                  </strong>
                  <p className="muted-sm">
                    {activeQuiz.missedTopics.length === 0
                      ? 'Clean sweep — your retention on today’s concepts is solid.'
                      : 'Send any missed topics straight into tomorrow’s study plan so nothing slips.'}
                  </p>
                </div>
              </div>
              {activeQuiz.missedTopics.length > 0 && (
                <div className="reinforce-list">
                  {activeQuiz.missedTopics.map((topic) => (
                    <div key={topic} className="reinforce-row">
                      <span>Missed topic: {topic}</span>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={Boolean(addedTopics[topic])}
                        onClick={() => handleReinforce(topic)}
                      >
                        <Plus size={14} aria-hidden="true" />
                        <span>
                          {addedTopics[topic] ? "Added to tomorrow's plan" : "Add to tomorrow's review"}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Past Quizzes History */}
      {completedHistory.length > 0 && (
        <section className="card">
          <h2>Completed quiz log</h2>
          <p className="section-sub">Your recent daily retrieval checks.</p>
          <div className="table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Subject</th>
                  <th>Topics tested</th>
                  <th className="num">Score</th>
                  <th className="num">Points</th>
                </tr>
              </thead>
              <tbody>
                {completedHistory.map((q) => (
                  <tr key={q.id}>
                    <td className="mono">{q.date}</td>
                    <td>{q.subject}</td>
                    <td>{q.sourceTopics.slice(0, 2).join(' · ')}</td>
                    <td className="num mono">
                      {q.score}/{q.total}
                    </td>
                    <td className="num mono pts">+{q.bonusPoints}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
