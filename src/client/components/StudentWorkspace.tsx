import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  HelpCircle,
  MessageSquare,
  Plus,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CohortRecord,
  FORMATTING_STANDARD_RULES,
  FormattingCheckResult,
  MessageRecord,
  ProjectArtifacts,
  ProjectRecord,
  STAGES,
  STAGE_INDEX,
  StageId,
} from '../../shared/types';
import {
  changeProjectStage,
  checkProjectFormatting,
  completeProject,
  fetchProjectDetail,
  saveProjectArtifacts,
  sendFacilitatorMessage,
} from '../api';

interface StudentWorkspaceProps {
  projectId: string;
  onNotify: (msg: string) => void;
  onProjectLoaded?: (info: {
    projectId: string;
    studentName: string;
    topic: string;
  }) => void;
}

export function StudentWorkspace({
  projectId,
  onNotify,
  onProjectLoaded,
}: StudentWorkspaceProps) {
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [cohort, setCohort] = useState<CohortRecord | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [stats, setStats] = useState({
    questionRate: 100,
    cheatingBlockedCount: 0,
    groundedCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [stageReadyHint, setStageReadyHint] = useState(false);

  const [draftArtifacts, setDraftArtifacts] = useState<ProjectArtifacts | null>(null);
  const [savingArtifacts, setSavingArtifacts] = useState(false);

  const [newStepText, setNewStepText] = useState('');
  const [newStepOwner, setNewStepOwner] = useState('');
  const [newStepDeadline, setNewStepDeadline] = useState('');

  const [newSourceTitle, setNewSourceTitle] = useState('');
  const [newSourceType, setNewSourceType] = useState('Научная статья');

  const [structureText, setStructureText] = useState('');
  const [bibliographyText, setBibliographyText] = useState('');
  const [formattingResult, setFormattingResult] =
    useState<FormattingCheckResult | null>(null);
  const [checkingFormat, setCheckingFormat] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatFormRef = useRef<HTMLFormElement | null>(null);

  async function loadProject() {
    setLoading(true);
    try {
      const res = await fetchProjectDetail(projectId);
      setProject(res.project);
      setCohort(res.cohort);
      setMessages(res.messages);
      setStats(res.stats);
      setDraftArtifacts(res.project.artifacts);
      setStructureText(res.project.artifacts.structureNotes);
      setBibliographyText(res.project.artifacts.bibliographyDraft);
      setNewStepOwner((prev) => prev || res.project.studentName);
      setError('');
      onProjectLoaded?.({
        projectId: res.project.id,
        studentName: res.project.studentName,
        topic: res.project.topic,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки проекта');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProject();
  }, [projectId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function handleSendMessage(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = inputText.trim();
    if (!text || !project || sending) return;

    const tempId = `temp-${Date.now()}`;
    const optimisticUserMsg: MessageRecord = {
      id: tempId,
      projectId: project.id,
      role: 'user',
      stage: project.currentStage,
      content: text,
      hasQuestion: false,
      grounded: true,
      cheatingBlocked: false,
      artifactUpdated: false,
      coherenceOk: true,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setInputText('');
    setSending(true);

    try {
      const res = await sendFacilitatorMessage(project.id, text);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        res.userMessage,
        res.assistantMessage,
      ]);
      setProject((prev) =>
        prev
          ? {
              ...prev,
              artifacts: res.artifacts,
              checklist: res.checklist,
            }
          : prev,
      );
      setDraftArtifacts(res.artifacts);
      if (
        res.artifacts.structureNotes &&
        res.artifacts.structureNotes !== project.artifacts.structureNotes &&
        (!structureText.trim() || structureText === project.artifacts.structureNotes)
      ) {
        setStructureText(res.artifacts.structureNotes);
      }
      if (
        res.artifacts.bibliographyDraft &&
        res.artifacts.bibliographyDraft !== project.artifacts.bibliographyDraft &&
        (!bibliographyText.trim() || bibliographyText === project.artifacts.bibliographyDraft)
      ) {
        setBibliographyText(res.artifacts.bibliographyDraft);
      }
      setStageReadyHint(res.stageReady);
      setStats(res.stats);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInputText(text);
      onNotify(
        err instanceof Error ? err.message : 'Не удалось отправить сообщение',
      );
    } finally {
      setSending(false);
    }
  }

  function handleChatKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      chatFormRef.current?.requestSubmit();
    }
  }

  async function handleStageSelect(targetStage: StageId, markCurrentComplete = false) {
    if (!project) return;
    try {
      const res = await changeProjectStage(
        project.id,
        targetStage,
        markCurrentComplete,
      );
      setStageReadyHint(false);
      await loadProject();
      const stageTitle =
        STAGES.find((s) => s.id === res.currentStage)?.title ?? res.currentStage;
      onNotify(`Открыт этап: ${stageTitle}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось сменить этап');
    }
  }

  async function handleSaveArtifacts(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!project || !draftArtifacts) return;
    setSavingArtifacts(true);
    try {
      const res = await saveProjectArtifacts(project.id, draftArtifacts);
      setProject((prev) =>
        prev
          ? {
              ...prev,
              artifacts: res.artifacts,
              checklist: res.checklist ?? prev.checklist,
            }
          : prev,
      );
      setDraftArtifacts(res.artifacts);
      onNotify('Карточка проекта сохранена');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSavingArtifacts(false);
    }
  }

  async function handleAddPlanStep() {
    if (!project || !draftArtifacts || !newStepText.trim()) return;
    const nextSteps = [
      ...draftArtifacts.planSteps,
      {
        step: newStepText.trim(),
        owner: newStepOwner.trim() || project.studentName,
        deadline: newStepDeadline.trim() || 'Срок не указан',
        done: false,
      },
    ];
    try {
      const res = await saveProjectArtifacts(project.id, { planSteps: nextSteps });
      setDraftArtifacts(res.artifacts);
      setProject((prev) =>
        prev
          ? {
              ...prev,
              artifacts: res.artifacts,
              checklist: res.checklist ?? prev.checklist,
            }
          : prev,
      );
      setNewStepText('');
      setNewStepDeadline('');
      onNotify('Шаг добавлен в план');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось добавить шаг');
    }
  }

  async function handleTogglePlanStep(index: number) {
    if (!project || !draftArtifacts) return;
    const nextSteps = draftArtifacts.planSteps.map((s, idx) =>
      idx === index ? { ...s, done: !s.done } : s,
    );
    try {
      const res = await saveProjectArtifacts(project.id, { planSteps: nextSteps });
      setDraftArtifacts(res.artifacts);
      setProject((prev) => (prev ? { ...prev, artifacts: res.artifacts } : prev));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось обновить шаг');
    }
  }

  async function handleRemovePlanStep(index: number) {
    if (!project || !draftArtifacts) return;
    const nextSteps = draftArtifacts.planSteps.filter((_, idx) => idx !== index);
    try {
      const res = await saveProjectArtifacts(project.id, { planSteps: nextSteps });
      setDraftArtifacts(res.artifacts);
      setProject((prev) => (prev ? { ...prev, artifacts: res.artifacts } : prev));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось удалить шаг');
    }
  }

  async function handleAddSource() {
    if (!project || !draftArtifacts || !newSourceTitle.trim()) return;
    const nextSources = [
      ...draftArtifacts.sources,
      {
        title: newSourceTitle.trim(),
        type: newSourceType,
        relevance: 'Добавлен',
      },
    ];
    try {
      const res = await saveProjectArtifacts(project.id, { sources: nextSources });
      setDraftArtifacts(res.artifacts);
      setProject((prev) =>
        prev
          ? {
              ...prev,
              artifacts: res.artifacts,
              checklist: res.checklist ?? prev.checklist,
            }
          : prev,
      );
      setNewSourceTitle('');
      onNotify('Источник добавлен в список');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось добавить источник');
    }
  }

  async function handleRemoveSource(index: number) {
    if (!project || !draftArtifacts) return;
    const nextSources = draftArtifacts.sources.filter((_, idx) => idx !== index);
    try {
      const res = await saveProjectArtifacts(project.id, { sources: nextSources });
      setDraftArtifacts(res.artifacts);
      setProject((prev) => (prev ? { ...prev, artifacts: res.artifacts } : prev));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось удалить источник');
    }
  }

  async function handleRunFormatCheck(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!project) return;
    setCheckingFormat(true);
    try {
      const res = await checkProjectFormatting(
        project.id,
        structureText,
        bibliographyText,
      );
      setFormattingResult(res.result);
      setProject((prev) =>
        prev
          ? {
              ...prev,
              artifacts: res.artifacts,
              checklist: res.checklist,
            }
          : prev,
      );
      setDraftArtifacts(res.artifacts);
      onNotify('Проверка оформления выполнена');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка проверки');
    } finally {
      setCheckingFormat(false);
    }
  }

  async function handleCompleteProject() {
    if (!project) return;
    try {
      const res = await completeProject(project.id);
      setProject((prev) =>
        prev ? { ...prev, status: res.status, checklist: res.checklist } : prev,
      );
      onNotify('Поздравляем! Проект успешно завершён');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось завершить проект');
    }
  }

  if (loading) {
    return <div className="card">Загружаем рабочее пространство проекта...</div>;
  }

  if (error || !project || !draftArtifacts) {
    return (
      <div role="alert" className="alert-banner">
        {error || 'Проект не найден'}
      </div>
    );
  }

  const currentStageIndex = STAGE_INDEX[project.currentStage];
  const currentStageDef = STAGES[currentStageIndex];
  const nextStageDef =
    currentStageIndex < STAGES.length - 1 ? STAGES[currentStageIndex + 1] : null;

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '1rem',
          flexWrap: 'wrap',
          marginBottom: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
            <span className="badge badge-neutral">
              {project.studentName} · {project.studentGrade}
            </span>
            <span className="badge badge-primary">{project.subject}</span>
            {cohort && (
              <span className="badge badge-neutral">
                Руководитель: {cohort.teacherName}
              </span>
            )}
            {project.status === 'completed' && (
              <span className="badge badge-success">
                <CheckCircle2 size={14} aria-hidden="true" />
                Проект завершён
              </span>
            )}
          </div>
          <h1 style={{ fontSize: '1.45rem' }}>{project.topic}</h1>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span className="badge badge-success">
            <HelpCircle size={14} aria-hidden="true" />
            Вопросов наставника: {stats.questionRate}%
          </span>
          {stats.cheatingBlockedCount > 0 && (
            <span className="badge badge-warning">
              <ShieldAlert size={14} aria-hidden="true" />
              Запросов "сделай за меня": {stats.cheatingBlockedCount}
            </span>
          )}
        </div>
      </div>

      {project.teacherComment && (
        <div className="teacher-note-banner" role="note">
          <MessageSquare size={20} color="var(--warning)" aria-hidden="true" />
          <div>
            <strong>Комментарий учителя:</strong> {project.teacherComment}
          </div>
        </div>
      )}

      <nav className="stepper-nav" aria-label="Этапы проекта">
        <ol className="stepper-list">
          {STAGES.map((stage) => {
            const isCurrent = stage.id === project.currentStage;
            const isDone = project.checklist[stage.id];
            return (
              <li key={stage.id}>
                <button
                  type="button"
                  className={`step-btn ${isDone ? 'step-done' : ''}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => handleStageSelect(stage.id, false)}
                >
                  <span className="step-num">
                    {isDone ? '✓' : stage.order}
                  </span>
                  <span>{stage.shortTitle}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="workspace-grid">
        <section className="card chat-panel" aria-label="Диалог с наставником">
          <div className="chat-header">
            <div>
              <h2 style={{ fontSize: '1.05rem' }}>
                Этап {currentStageDef.order}: {currentStageDef.title}
              </h2>
              <p className="hint">{currentStageDef.description}</p>
            </div>
            {nextStageDef ? (
              <button
                type="button"
                className={`btn btn-sm ${stageReadyHint ? 'btn-success' : ''}`}
                onClick={() => handleStageSelect(nextStageDef.id, true)}
              >
                К этапу "{nextStageDef.shortTitle}"
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-success"
                onClick={handleCompleteProject}
              >
                <CheckCircle2 size={15} aria-hidden="true" />
                Завершить проект
              </button>
            )}
          </div>

          <div className="chat-messages">
            {messages.map((msg) => (
              <article
                key={msg.id}
                className={`msg-bubble ${
                  msg.role === 'assistant' ? 'msg-assistant' : 'msg-user'
                }`}
              >
                <div className="msg-meta">
                  <span>
                    {msg.role === 'assistant' ? 'Наставник' : project.studentName}
                  </span>
                  {msg.role === 'assistant' && msg.cheatingBlocked && (
                    <span className="badge badge-warning">
                      <ShieldAlert size={12} aria-hidden="true" />
                      Готовый текст не выдан - переведено в вопрос
                    </span>
                  )}
                  {msg.role === 'assistant' && msg.artifactUpdated && (
                    <span className="badge badge-success">
                      <Sparkles size={12} aria-hidden="true" />
                      Карточка обновлена
                    </span>
                  )}
                </div>
                <div>{msg.content}</div>
              </article>
            ))}
            <div ref={chatEndRef} />
          </div>

          <div className="quick-chips" aria-label="Примеры реплик">
            {currentStageDef.quickPrompts.map((promptText) => (
              <button
                key={promptText}
                type="button"
                className="chip-btn"
                onClick={() => setInputText(promptText)}
              >
                {promptText}
              </button>
            ))}
          </div>

          <form
            ref={chatFormRef}
            className="chat-form"
            onSubmit={handleSendMessage}
          >
            <div style={{ flex: 1 }}>
              <label htmlFor="chat-input" className="visually-hidden">
                Сообщение наставнику
              </label>
              <textarea
                id="chat-input"
                name="message"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleChatKeyDown}
                placeholder="Напиши свою мысль, ответ на вопрос или сомнение... (Enter - отправить, Shift+Enter - перенос)"
                disabled={sending}
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={sending || !inputText.trim()}
            >
              <Send size={16} aria-hidden="true" />
              {sending ? 'Думаю...' : 'Отправить'}
            </button>
          </form>
        </section>

        <aside className="artifact-stack" aria-label="Артефакты проекта">
          <div className="card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '0.6rem',
              }}
            >
              <h2 style={{ fontSize: '1.05rem' }}>
                {currentStageDef.artifactTitle}
              </h2>
              <span className="badge badge-neutral">
                Этап {currentStageDef.order}/6
              </span>
            </div>

            <ul className="checklist">
              {currentStageDef.completionCriteria.map((criterion) => (
                <li key={criterion}>
                  <ClipboardCheck
                    size={16}
                    color="var(--primary)"
                    style={{ flexShrink: 0, marginTop: '2px' }}
                    aria-hidden="true"
                  />
                  <span>{criterion}</span>
                </li>
              ))}
            </ul>
          </div>

          {project.currentStage === 'goal' && (
            <form className="card" onSubmit={handleSaveArtifacts}>
              <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>
                Карточка замысла
              </h3>
              <div className="form-group">
                <label htmlFor="art-problem">Проблема</label>
                <textarea
                  id="art-problem"
                  rows={2}
                  value={draftArtifacts.problem}
                  onChange={(e) =>
                    setDraftArtifacts({ ...draftArtifacts, problem: e.target.value })
                  }
                />
              </div>
              <div className="form-group">
                <label htmlFor="art-goal">Цель работы</label>
                <textarea
                  id="art-goal"
                  rows={2}
                  value={draftArtifacts.goal}
                  onChange={(e) =>
                    setDraftArtifacts({ ...draftArtifacts, goal: e.target.value })
                  }
                />
              </div>
              <div className="form-group">
                <label htmlFor="art-hypothesis">Гипотеза</label>
                <textarea
                  id="art-hypothesis"
                  rows={2}
                  value={draftArtifacts.hypothesis}
                  onChange={(e) =>
                    setDraftArtifacts({
                      ...draftArtifacts,
                      hypothesis: e.target.value,
                    })
                  }
                />
              </div>
              <div className="form-group">
                <label htmlFor="art-audience">Целевая аудитория</label>
                <input
                  id="art-audience"
                  type="text"
                  value={draftArtifacts.audience}
                  onChange={(e) =>
                    setDraftArtifacts({
                      ...draftArtifacts,
                      audience: e.target.value,
                    })
                  }
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={savingArtifacts}
              >
                <Save size={15} aria-hidden="true" />
                {savingArtifacts ? 'Сохраняем...' : 'Сохранить карточку'}
              </button>
            </form>
          )}

          {project.currentStage === 'plan' && (
            <div className="card">
              <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>
                Этапы и ответственные
              </h3>
              {draftArtifacts.planSteps.length === 0 ? (
                <p className="hint" style={{ marginBottom: '0.75rem' }}>
                  Шаги пока не добавлены. Обсуди этапы с наставником и добавь шаги с ответственным и сроком ниже.
                </p>
              ) : (
                <ul className="checklist" style={{ marginBottom: '1rem' }}>
                  {draftArtifacts.planSteps.map((item, idx) => (
                    <li
                      key={`${item.step}-${idx}`}
                      style={{
                        justifyContent: 'space-between',
                        background: 'var(--surface-muted)',
                        padding: '0.5rem 0.65rem',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      <label
                        style={{
                          display: 'flex',
                          gap: '0.5rem',
                          alignItems: 'flex-start',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => handleTogglePlanStep(idx)}
                        />
                        <span>
                          <strong>{item.step}</strong>
                          <span className="hint" style={{ display: 'block' }}>
                            {item.owner} · {item.deadline}
                          </span>
                        </span>
                      </label>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Удалить шаг ${item.step}`}
                        onClick={() => handleRemovePlanStep(idx)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="form-group">
                <label htmlFor="new-step-text">Новый шаг плана</label>
                <input
                  id="new-step-text"
                  type="text"
                  value={newStepText}
                  onChange={(e) => setNewStepText(e.target.value)}
                  placeholder="Например, Провести опрос среди 30 учеников"
                />
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '0.5rem',
                  marginBottom: '0.75rem',
                }}
              >
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="new-step-owner">Ответственный</label>
                  <input
                    id="new-step-owner"
                    type="text"
                    value={newStepOwner}
                    onChange={(e) => setNewStepOwner(e.target.value)}
                    placeholder="Имя ответственного"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="new-step-deadline">Срок</label>
                  <input
                    id="new-step-deadline"
                    type="text"
                    value={newStepDeadline}
                    onChange={(e) => setNewStepDeadline(e.target.value)}
                    placeholder="До 20.12"
                  />
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleAddPlanStep}
              >
                <Plus size={15} aria-hidden="true" />
                Добавить шаг
              </button>
            </div>
          )}

          {project.currentStage === 'research' && (
            <div className="card">
              <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>
                Методика и источники
              </h3>
              <form onSubmit={handleSaveArtifacts} style={{ marginBottom: '1rem' }}>
                <div className="form-group">
                  <label htmlFor="art-methodology">
                    Методика сбора данных (опрос, эксперимент, выборка)
                  </label>
                  <textarea
                    id="art-methodology"
                    rows={3}
                    value={draftArtifacts.methodology}
                    onChange={(e) =>
                      setDraftArtifacts({
                        ...draftArtifacts,
                        methodology: e.target.value,
                      })
                    }
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-sm"
                  disabled={savingArtifacts}
                >
                  <Save size={14} aria-hidden="true" />
                  Сохранить методику
                </button>
              </form>

              <h4 style={{ fontSize: '0.92rem', marginBottom: '0.5rem' }}>
                Список источников ({draftArtifacts.sources.length})
              </h4>
              <ul className="checklist" style={{ marginBottom: '0.9rem' }}>
                {draftArtifacts.sources.map((src, idx) => (
                  <li
                    key={`${src.title}-${idx}`}
                    style={{
                      justifyContent: 'space-between',
                      background: 'var(--surface-muted)',
                      padding: '0.5rem 0.65rem',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                        {src.title}
                      </div>
                      <div className="hint">
                        {src.type} · {src.relevance}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Удалить источник ${src.title}`}
                      onClick={() => handleRemoveSource(idx)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="form-group">
                <label htmlFor="new-source-title">Добавить источник</label>
                <input
                  id="new-source-title"
                  type="text"
                  value={newSourceTitle}
                  onChange={(e) => setNewSourceTitle(e.target.value)}
                  placeholder="Автор, название, год или ссылка"
                />
              </div>
              <div className="form-group">
                <label htmlFor="new-source-type">Тип источника</label>
                <select
                  id="new-source-type"
                  value={newSourceType}
                  onChange={(e) => setNewSourceType(e.target.value)}
                >
                  <option value="Научная статья">Научная статья</option>
                  <option value="Книга / учебник">Книга / учебник</option>
                  <option value="Нормативный документ">Нормативный документ</option>
                  <option value="Веб-ресурс">Веб-ресурс</option>
                </select>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleAddSource}
              >
                <Plus size={15} aria-hidden="true" />
                Добавить источник
              </button>
            </div>
          )}

          {project.currentStage === 'analysis' && (
            <form className="card" onSubmit={handleSaveArtifacts}>
              <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>
                Анализ данных и черновик выводов
              </h3>
              <div className="form-group">
                <label htmlFor="art-findings">Полученные данные и наблюдения</label>
                <textarea
                  id="art-findings"
                  rows={3}
                  value={draftArtifacts.findings}
                  onChange={(e) =>
                    setDraftArtifacts({ ...draftArtifacts, findings: e.target.value })
                  }
                />
              </div>
              <div className="form-group">
                <label htmlFor="art-conclusions">
                  Черновик выводов (сопоставление с гипотезой)
                </label>
                <textarea
                  id="art-conclusions"
                  rows={3}
                  value={draftArtifacts.conclusionsDraft}
                  onChange={(e) =>
                    setDraftArtifacts({
                      ...draftArtifacts,
                      conclusionsDraft: e.target.value,
                    })
                  }
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={savingArtifacts}
              >
                <Save size={15} aria-hidden="true" />
                Сохранить выводы
              </button>
            </form>
          )}

          {project.currentStage === 'formatting' && (
            <div className="card">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  marginBottom: '0.75rem',
                }}
              >
                <BookOpenCheck size={18} color="var(--primary)" aria-hidden="true" />
                <h3 style={{ fontSize: '1rem' }}>
                  Проверка структуры и списка литературы
                </h3>
              </div>

              <div
                style={{
                  background: 'var(--surface-muted)',
                  padding: '0.65rem 0.8rem',
                  borderRadius: 'var(--radius-sm)',
                  marginBottom: '0.9rem',
                  fontSize: '0.8rem',
                }}
              >
                <strong>Памятка ГОСТ Р 7.0.100-2018:</strong>
                <ul className="checklist" style={{ marginTop: '0.35rem' }}>
                  {FORMATTING_STANDARD_RULES.gostRules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </div>

              <form onSubmit={handleRunFormatCheck}>
                <div className="form-group">
                  <label htmlFor="fmt-structure">Оглавление / разделы работы</label>
                  <textarea
                    id="fmt-structure"
                    rows={3}
                    value={structureText}
                    onChange={(e) => setStructureText(e.target.value)}
                    placeholder="Титульный лист, Введение (актуальность, цель, задачи, гипотеза, методы), Основная часть, Заключение, Список литературы"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="fmt-bib">Черновик списка литературы</label>
                  <textarea
                    id="fmt-bib"
                    rows={4}
                    value={bibliographyText}
                    onChange={(e) => setBibliographyText(e.target.value)}
                    placeholder="1. Фамилия И. О. Название // Журнал. - 2024. - № 2..."
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={checkingFormat}
                >
                  <ClipboardCheck size={15} aria-hidden="true" />
                  {checkingFormat ? 'Проверяем...' : 'Проверить оформление'}
                </button>
              </form>

              {formattingResult && (
                <div style={{ marginTop: '1rem' }}>
                  <div
                    className={`badge ${
                      formattingResult.score >= formattingResult.maxScore - 1
                        ? 'badge-success'
                        : 'badge-warning'
                    }`}
                    style={{ marginBottom: '0.6rem' }}
                  >
                    Соответствие требованиям: {formattingResult.score} из{' '}
                    {formattingResult.maxScore}
                  </div>
                  <ul className="checklist">
                    {[
                      ...formattingResult.structureItems,
                      ...formattingResult.bibliographyItems,
                    ].map((item) => (
                      <li key={item.label}>
                        {item.passed ? (
                          <CheckCircle2
                            size={16}
                            color="var(--success)"
                            style={{ flexShrink: 0, marginTop: '2px' }}
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle
                            size={16}
                            color="var(--warning)"
                            style={{ flexShrink: 0, marginTop: '2px' }}
                            aria-hidden="true"
                          />
                        )}
                        <div>
                          <div style={{ fontWeight: 600 }}>{item.label}</div>
                          <div className="hint">{item.hint}</div>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {formattingResult.guidingQuestions.length > 0 && (
                    <div
                      style={{
                        marginTop: '0.9rem',
                        padding: '0.75rem',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--surface-accent)',
                        border: '1px solid var(--primary)',
                      }}
                    >
                      <strong style={{ fontSize: '0.86rem', display: 'block', marginBottom: '0.35rem' }}>
                        Вопросы наставника по доработке текста:
                      </strong>
                      <ul className="checklist">
                        {formattingResult.guidingQuestions.map((q) => (
                          <li key={q}>
                            <HelpCircle
                              size={15}
                              color="var(--primary)"
                              style={{ flexShrink: 0, marginTop: '2px' }}
                              aria-hidden="true"
                            />
                            <span>{q}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <details style={{ marginTop: '1rem', fontSize: '0.84rem' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                  Собранные материалы карточки (для вставки в документ)
                </summary>
                <div
                  style={{
                    marginTop: '0.6rem',
                    padding: '0.75rem',
                    background: 'var(--surface-muted)',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div><strong>Проблема:</strong> {draftArtifacts.problem || '-'}</div>
                  <div><strong>Цель:</strong> {draftArtifacts.goal || '-'}</div>
                  <div><strong>Гипотеза:</strong> {draftArtifacts.hypothesis || '-'}</div>
                  <div><strong>Методика:</strong> {draftArtifacts.methodology || '-'}</div>
                  <div><strong>Наблюдения:</strong> {draftArtifacts.findings || '-'}</div>
                  <div><strong>Выводы:</strong> {draftArtifacts.conclusionsDraft || '-'}</div>
                </div>
              </details>
            </div>
          )}

          {project.currentStage === 'reflection' && (
            <form className="card" onSubmit={handleSaveArtifacts}>
              <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>
                Лист рефлексии
              </h3>
              <div className="form-group">
                <label htmlFor="ref-success">Что получилось лучше всего?</label>
                <textarea
                  id="ref-success"
                  rows={2}
                  value={draftArtifacts.reflectionSuccess}
                  onChange={(e) =>
                    setDraftArtifacts({
                      ...draftArtifacts,
                      reflectionSuccess: e.target.value,
                    })
                  }
                />
              </div>
              <div className="form-group">
                <label htmlFor="ref-challenges">С какими трудностями столкнулся?</label>
                <textarea
                  id="ref-challenges"
                  rows={2}
                  value={draftArtifacts.reflectionChallenges}
                  onChange={(e) =>
                    setDraftArtifacts({
                      ...draftArtifacts,
                      reflectionChallenges: e.target.value,
                    })
                  }
                />
              </div>
              <div className="form-group">
                <label htmlFor="ref-next">Что улучшишь в следующем проекте?</label>
                <textarea
                  id="ref-next"
                  rows={2}
                  value={draftArtifacts.reflectionNext}
                  onChange={(e) =>
                    setDraftArtifacts({
                      ...draftArtifacts,
                      reflectionNext: e.target.value,
                    })
                  }
                />
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={savingArtifacts}
                >
                  <Save size={15} aria-hidden="true" />
                  Сохранить лист рефлексии
                </button>
                {project.status !== 'completed' && (
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    onClick={handleCompleteProject}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    Завершить проект
                  </button>
                )}
              </div>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
