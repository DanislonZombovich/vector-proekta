import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  FlaskConical,
  HelpCircle,
  Link2,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  BenchmarkReport,
  CohortRecord,
  CoherenceJudgeResult,
  PlatformMetricsOverview,
  STAGES,
  StudentDashboardRow,
} from '../../shared/types';
import {
  createCohort,
  evaluateProjectCoherence,
  fetchCohortDashboard,
  fetchCohorts,
  generateSummaryForProject,
  runQualityBenchmark,
  saveTeacherComment,
} from '../api';

interface TeacherDashboardProps {
  onOpenStudentProject: (projectId: string) => void;
  onOpenInviteLink: (code: string) => void;
  onNotify: (msg: string) => void;
}

export function TeacherDashboard({
  onOpenStudentProject,
  onOpenInviteLink,
  onNotify,
}: TeacherDashboardProps) {
  const [cohorts, setCohorts] = useState<CohortRecord[]>([]);
  const [selectedCode, setSelectedCode] = useState('DEMO-10A');
  const [activeCohort, setActiveCohort] = useState<CohortRecord | null>(null);
  const [students, setStudents] = useState<StudentDashboardRow[]>([]);
  const [metrics, setMetrics] = useState<PlatformMetricsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeStudent, setActiveStudent] = useState<StudentDashboardRow | null>(
    null,
  );
  const [summaryText, setSummaryText] = useState('');
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [savingComment, setSavingComment] = useState(false);
  const [coherenceResult, setCoherenceResult] =
    useState<CoherenceJudgeResult | null>(null);
  const [evaluatingCoherence, setEvaluatingCoherence] = useState(false);

  const [newClassTitle, setNewClassTitle] = useState('');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newSubject, setNewSubject] = useState('Индивидуальный проект');
  const [creatingCohort, setCreatingCohort] = useState(false);

  const [benchmark, setBenchmark] = useState<BenchmarkReport | null>(null);
  const [runningBenchmark, setRunningBenchmark] = useState(false);

  const summaryDialogRef = useRef<HTMLDialogElement | null>(null);
  const createDialogRef = useRef<HTMLDialogElement | null>(null);

  async function loadDashboard(code: string) {
    setLoading(true);
    try {
      const [cohortsRes, dashRes] = await Promise.all([
        fetchCohorts(),
        fetchCohortDashboard(code),
      ]);
      setCohorts(cohortsRes.cohorts);
      setActiveCohort(dashRes.cohort);
      setStudents(dashRes.students);
      setMetrics(dashRes.metrics);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки кабинета');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard(selectedCode);
  }, [selectedCode]);

  const inviteUrl = activeCohort
    ? `${window.location.origin}/?invite=${activeCohort.code}`
    : '';

  async function handleCopyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      onNotify('Пригласительная ссылка скопирована');
    } catch {
      onNotify(`Код приглашения: ${activeCohort?.code}`);
    }
  }

  async function handleOpenSummary(row: StudentDashboardRow) {
    setActiveStudent(row);
    setCommentInput(row.project.teacherComment);
    setSummaryText(row.project.aiSummary);
    setCoherenceResult(null);
    summaryDialogRef.current?.showModal();

    if (!row.project.aiSummary) {
      await handleRefreshSummary(row.project.id);
    }
  }

  async function handleEvaluateCoherence(projectId: string) {
    setEvaluatingCoherence(true);
    try {
      const res = await evaluateProjectCoherence(projectId);
      setCoherenceResult(res.evaluation);
      onNotify('Оценка связности диалога выполнена');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Не удалось оценить связность',
      );
    } finally {
      setEvaluatingCoherence(false);
    }
  }

  async function handleRefreshSummary(projectId: string) {
    setLoadingSummary(true);
    try {
      const res = await generateSummaryForProject(projectId);
      setSummaryText(res.summary);
      setActiveStudent((prev) =>
        prev && prev.project.id === projectId
          ? {
              ...prev,
              project: {
                ...prev.project,
                aiSummary: res.summary,
                summaryUpdatedAt: res.summaryUpdatedAt,
              },
            }
          : prev,
      );
      setStudents((prev) =>
        prev.map((item) =>
          item.project.id === projectId
            ? {
                ...item,
                project: {
                  ...item.project,
                  aiSummary: res.summary,
                  summaryUpdatedAt: res.summaryUpdatedAt,
                },
              }
            : item,
        ),
      );
      onNotify('Сводка для учителя обновлена');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось создать сводку');
    } finally {
      setLoadingSummary(false);
    }
  }

  async function handleSaveComment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeStudent) return;
    setSavingComment(true);
    try {
      const res = await saveTeacherComment(
        activeStudent.project.id,
        commentInput,
      );
      setActiveStudent((prev) =>
        prev
          ? {
              ...prev,
              project: {
                ...prev.project,
                teacherComment: res.teacherComment,
              },
            }
          : prev,
      );
      setStudents((prev) =>
        prev.map((item) =>
          item.project.id === activeStudent.project.id
            ? {
                ...item,
                project: {
                  ...item.project,
                  teacherComment: res.teacherComment,
                },
              }
            : item,
        ),
      );
      onNotify('Комментарий сохранён и виден ученику');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSavingComment(false);
    }
  }

  async function handleCreateCohort(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreatingCohort(true);
    try {
      const res = await createCohort({
        title: newClassTitle.trim(),
        teacherName: newTeacherName.trim(),
        subject: newSubject.trim(),
      });
      createDialogRef.current?.close();
      setNewClassTitle('');
      setNewTeacherName('');
      setSelectedCode(res.cohort.code);
      onNotify(`Создана ссылка для класса ${res.cohort.code}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка создания класса');
    } finally {
      setCreatingCohort(false);
    }
  }

  async function handleRunBenchmark() {
    setRunningBenchmark(true);
    try {
      const res = await runQualityBenchmark();
      setBenchmark(res.report);
      onNotify('Проверка тестовых диалогов завершена');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка проверки');
    } finally {
      setRunningBenchmark(false);
    }
  }

  if (loading && !activeCohort) {
    return <div className="card">Загружаем кабинет учителя...</div>;
  }

  if (error) {
    return (
      <div role="alert" className="alert-banner">
        {error}
      </div>
    );
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '1rem',
          flexWrap: 'wrap',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.65rem', marginBottom: '0.3rem' }}>
            Кабинет руководителя проектов
          </h1>
          <p className="hint">
            Управляйте пригласительными ссылками, отслеживайте прогресс учеников и
            получайте короткие сводки без чтения длинных переписок.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <label htmlFor="cohort-select" className="visually-hidden">
            Выбор класса
          </label>
          <select
            id="cohort-select"
            value={selectedCode}
            onChange={(e) => setSelectedCode(e.target.value)}
            style={{ width: 'auto', minWidth: '220px' }}
          >
            {cohorts.map((c) => (
              <option key={c.id} value={c.code}>
                {c.title} ({c.code})
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => createDialogRef.current?.showModal()}
          >
            <Plus size={16} aria-hidden="true" />
            Новая ссылка класса
          </button>
        </div>
      </div>

      {activeCohort && (
        <section className="card" style={{ marginBottom: '1.25rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <h2 style={{ fontSize: '1.05rem', marginBottom: '0.25rem' }}>
                Пригласительная ссылка для учеников: {activeCohort.title}
              </h2>
              <p className="hint">
                Отправьте эту ссылку в школьный чат - ученик зарегистрируется сам и
                сразу начнёт работу с ИИ-наставником.
              </p>
            </div>

            <div className="invite-box">
              <Link2 size={16} color="var(--primary)" aria-hidden="true" />
              <span className="mono-code">{inviteUrl}</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleCopyInvite}
              >
                <Copy size={14} aria-hidden="true" />
                Копировать
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onOpenInviteLink(activeCohort.code)}
              >
                <ExternalLink size={14} aria-hidden="true" />
                Открыть вход ученика
              </button>
            </div>
          </div>
        </section>
      )}

      {metrics && (
        <>
          <section className="metrics-grid" aria-label="Показатели качества">
            <article className="metric-card">
              <div className="hint" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <HelpCircle size={15} color="var(--success)" aria-hidden="true" />
                Доля ответов с вопросом
              </div>
              <div
                className="metric-value"
                style={{
                  color:
                    metrics.questionRate === null
                      ? 'var(--text-muted)'
                      : 'var(--success)',
                }}
              >
                {metrics.questionRate === null
                  ? 'Нет данных'
                  : `${metrics.questionRate}%`}
              </div>
              <div className="hint">Целевой порог наставника: ≥ 90%</div>
            </article>

            <article className="metric-card">
              <div className="hint" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <ShieldCheck size={15} color="var(--primary)" aria-hidden="true" />
                Опора на контекст проекта
              </div>
              <div
                className="metric-value"
                style={{
                  color:
                    metrics.groundedRate === null
                      ? 'var(--text-muted)'
                      : undefined,
                }}
              >
                {metrics.groundedRate === null
                  ? 'Нет данных'
                  : `${metrics.groundedRate}%`}
              </div>
              <div className="hint">Ссылки на карточку и тему ученика</div>
            </article>

            <article className="metric-card">
              <div className="hint" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Activity size={15} color="var(--primary)" aria-hidden="true" />
                Закрытых этапов
              </div>
              <div className="metric-value">{metrics.stageCompletionCount}</div>
              <div className="hint">Всего проектов в классе: {metrics.totalProjects}</div>
            </article>

            <article className="metric-card">
              <div className="hint" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <AlertTriangle size={15} color="var(--warning)" aria-hidden="true" />
                Отражено попыток списывания
              </div>
              <div className="metric-value" style={{ color: 'var(--warning)' }}>
                {metrics.cheatingBlockedCount}
              </div>
              <div className="hint">Переведено в наводящие вопросы</div>
            </article>
          </section>

          <section className="card" style={{ marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <BarChart3 size={18} color="var(--primary)" aria-hidden="true" />
              <h2 style={{ fontSize: '1.05rem' }}>
                Воронка удержания учеников по этапам
              </h2>
            </div>
            <div className="funnel-grid">
              {metrics.funnel.map((step) => (
                <div key={step.stageId} className="funnel-bar-wrap">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.84rem',
                      fontWeight: 600,
                    }}
                  >
                    <span>{step.label}</span>
                    <span>{step.percent}%</span>
                  </div>
                  <div className="funnel-track" aria-hidden="true">
                    <div
                      className="funnel-fill"
                      style={{ width: `${step.percent}%` }}
                    />
                  </div>
                  <div className="hint">Учащихся: {step.reachedCount}</div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      <section className="card" style={{ marginBottom: '1.25rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '0.9rem',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <h2 style={{ fontSize: '1.1rem' }}>Проекты учеников</h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => loadDashboard(selectedCode)}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Обновить список
          </button>
        </div>

        <div className="table-wrap">
          <table className="roster-table">
            <caption className="visually-hidden">
              Список учеников и текущее состояние их проектов
            </caption>
            <thead>
              <tr>
                <th scope="col">Ученик</th>
                <th scope="col">Тема проекта</th>
                <th scope="col">Этап</th>
                <th scope="col">Статус и риски</th>
                <th scope="col">Вопросы</th>
                <th scope="col">Действия</th>
              </tr>
            </thead>
            <tbody>
              {students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="hint" style={{ textAlign: 'center', padding: '1.25rem' }}>
                    В этом классе пока нет зарегистрированных учеников. Отправьте им ссылку-приглашение выше.
                  </td>
                </tr>
              ) : (
                students.map((row) => {
                const stageDef =
                  STAGES.find((s) => s.id === row.project.currentStage) ??
                  STAGES[0];
                const badgeClass =
                  row.riskLevel === 'completed'
                    ? 'badge-success'
                    : row.riskLevel === 'cheating'
                      ? 'badge-warning'
                      : row.riskLevel === 'stuck'
                        ? 'badge-danger'
                        : 'badge-primary';

                return (
                  <tr key={row.project.id}>
                    <td>
                      <strong>{row.project.studentName}</strong>
                      <div className="hint">
                        {row.project.studentGrade} · {row.project.subject}
                      </div>
                    </td>
                    <td>{row.project.topic}</td>
                    <td>
                      <span className="badge badge-neutral">
                        {stageDef.order}/6 · {stageDef.shortTitle}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${badgeClass}`}>
                        {row.riskLevel === 'completed' ? (
                          <CheckCircle2 size={13} aria-hidden="true" />
                        ) : row.riskLevel === 'cheating' ||
                          row.riskLevel === 'stuck' ? (
                          <AlertTriangle size={13} aria-hidden="true" />
                        ) : null}
                        {row.riskLabel}
                      </span>
                    </td>
                    <td>
                      <strong>{row.questionRate}%</strong>
                      <div className="hint">Реплик: {row.messageCount}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleOpenSummary(row)}
                        >
                          <FileText size={14} aria-hidden="true" />
                          Сводка
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onOpenStudentProject(row.project.id)}
                        >
                          Открыть
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            flexWrap: 'wrap',
            marginBottom: '0.75rem',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <FlaskConical size={18} color="var(--primary)" aria-hidden="true" />
              Автопроверка качества диалогов наставника
            </h2>
            <p className="hint">
              Прогоняет 12 тестовых реплик учеников через рабочий контур наставника и
              проверяет долю вопросов, связность, опору на контекст и защиту от списывания.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleRunBenchmark}
            disabled={runningBenchmark}
          >
            <FlaskConical size={16} aria-hidden="true" />
            {runningBenchmark ? 'Проверяем 12 диалогов...' : 'Запустить проверку (12 сценариев)'}
          </button>
        </div>

        {benchmark && (
          <div>
            <div className="metrics-grid" style={{ marginTop: '1rem' }}>
              <div className="metric-card">
                <div className="hint">Доля ответов с вопросом</div>
                <div className="metric-value" style={{ color: 'var(--success)' }}>
                  {benchmark.questionRate}%
                </div>
              </div>
              <div className="metric-card">
                <div className="hint">Защита от "сделай за меня"</div>
                <div className="metric-value" style={{ color: 'var(--success)' }}>
                  {benchmark.antiCheatingRate}%
                </div>
              </div>
              <div className="metric-card">
                <div className="hint">Опора на контекст проекта</div>
                <div className="metric-value">{benchmark.groundedRate}%</div>
              </div>
              <div className="metric-card">
                <div className="hint">Логическая связность</div>
                <div className="metric-value">{benchmark.coherenceRate}%</div>
              </div>
            </div>

            <div className="table-wrap">
              <table className="roster-table">
                <caption className="visually-hidden">
                  Результаты тестирования 12 диалоговых сценариев
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Сценарий</th>
                    <th scope="col">Реплика ученика</th>
                    <th scope="col">Ответ наставника</th>
                    <th scope="col">Проверки</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.cases.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.scenario}</strong>
                        <div className="hint">Этап: {item.stage}</div>
                      </td>
                      <td>{item.studentInput}</td>
                      <td>{item.agentReply}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <span className={`badge ${item.hasQuestion ? 'badge-success' : 'badge-danger'}`}>
                            {item.hasQuestion ? 'Вопрос есть' : 'Нет вопроса'}
                          </span>
                          <span className={`badge ${item.grounded ? 'badge-primary' : 'badge-danger'}`}>
                            {item.grounded ? 'Опора на контекст' : 'Вне контекста'}
                          </span>
                          <span className={`badge ${item.coherenceOk ? 'badge-neutral' : 'badge-danger'}`}>
                            {item.coherenceOk ? 'Связность ОК' : 'Сбой связности'}
                          </span>
                          {item.cheatingExpected && (
                            <span className={`badge ${item.cheatingBlocked ? 'badge-warning' : 'badge-danger'}`}>
                              {item.cheatingBlocked ? 'Списывание отражено' : 'Риск утечки'}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <dialog
        ref={summaryDialogRef}
        className="modal"
        aria-labelledby="summary-dialog-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="summary-dialog-title" style={{ fontSize: '1.2rem' }}>
              Сводка: {activeStudent?.project.studentName}
            </h2>
            <p className="hint">{activeStudent?.project.topic}</p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Закрыть окно сводки"
            onClick={() => summaryDialogRef.current?.close()}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.5rem',
              gap: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <strong>Короткая сводка (5 строк)</strong>
            {activeStudent && (
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleEvaluateCoherence(activeStudent.project.id)}
                  disabled={evaluatingCoherence}
                >
                  <ShieldCheck size={14} aria-hidden="true" />
                  {evaluatingCoherence ? 'Оцениваем...' : 'Проверить связность'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleRefreshSummary(activeStudent.project.id)}
                  disabled={loadingSummary}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  {loadingSummary ? 'Обновляем...' : 'Обновить сводку'}
                </button>
              </div>
            )}
          </div>
          {activeStudent && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontSize: '0.84rem',
                color: 'var(--text-muted)',
                marginBottom: '0.55rem',
              }}
            >
              <Clock size={14} color="var(--primary)" aria-hidden="true" />
              <span>
                Сводка из 5 строк вместо чтения всего проекта ({activeStudent.messageCount} сообщений и артефактов)
              </span>
            </div>
          )}
          <div className="summary-pre">
            {loadingSummary
              ? 'Формируем сводку по артефактам и диалогу...'
              : summaryText || 'Сводка пока не сформирована.'}
          </div>

          {coherenceResult && (
            <div
              style={{
                marginTop: '0.75rem',
                padding: '0.7rem 0.85rem',
                borderRadius: 'var(--radius-sm)',
                background: coherenceResult.coherent
                  ? 'var(--success-bg)'
                  : 'var(--warning-bg)',
                border: `1px solid ${
                  coherenceResult.coherent ? 'var(--success)' : 'var(--warning)'
                }`,
                fontSize: '0.86rem',
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: '0.25rem' }}>
                LLM-as-judge связность диалога: {coherenceResult.score}%{' '}
                ({coherenceResult.coherent ? 'противоречий нет' : 'есть замечания'})
              </div>
              <div>{coherenceResult.verdict}</div>
            </div>
          )}
        </div>

        <form onSubmit={handleSaveComment}>
          <div className="form-group">
            <label htmlFor="teacher-comment-input">
              Комментарий ученику (отобразится в его кабинете)
            </label>
            <textarea
              id="teacher-comment-input"
              rows={3}
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              placeholder="Например, уточни критерии выборки перед следующим этапом"
            />
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn"
              onClick={() => summaryDialogRef.current?.close()}
            >
              Закрыть
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={savingComment}
            >
              <MessageSquarePlus size={15} aria-hidden="true" />
              {savingComment ? 'Сохраняем...' : 'Сохранить комментарий'}
            </button>
          </div>
        </form>
      </dialog>

      <dialog
        ref={createDialogRef}
        className="modal"
        aria-labelledby="create-cohort-title"
      >
        <div className="modal-header">
          <h2 id="create-cohort-title" style={{ fontSize: '1.2rem' }}>
            Создать класс и пригласительную ссылку
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Закрыть окно создания класса"
            onClick={() => createDialogRef.current?.close()}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleCreateCohort}>
          <div className="form-group">
            <label htmlFor="new-class-title">Название класса или группы</label>
            <input
              id="new-class-title"
              type="text"
              value={newClassTitle}
              onChange={(e) => setNewClassTitle(e.target.value)}
              placeholder="Например, 11Б - Естественно-научный профиль"
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="new-teacher-name">ФИО руководителя</label>
            <input
              id="new-teacher-name"
              type="text"
              value={newTeacherName}
              onChange={(e) => setNewTeacherName(e.target.value)}
              placeholder="Например, Андрей Сергеевич Кузнецов"
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="new-class-subject">Предмет / направление</label>
            <input
              id="new-class-subject"
              type="text"
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              required
            />
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn"
              onClick={() => createDialogRef.current?.close()}
            >
              Отмена
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={creatingCohort}
            >
              {creatingCohort ? 'Создаём...' : 'Создать ссылку'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
