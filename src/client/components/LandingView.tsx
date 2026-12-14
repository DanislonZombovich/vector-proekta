import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  GraduationCap,
  Link2,
  MessageSquareMore,
  ShieldCheck,
} from 'lucide-react';

import type { SavedStudentProject } from '../App';

interface LandingViewProps {
  savedProject?: SavedStudentProject | null;
  onOpenJoin: (inviteCode: string) => void;
  onOpenTeacher: () => void;
  onOpenDemoStudent: () => void;
  onOpenProject: (projectId: string) => void;
}

export function LandingView({
  savedProject,
  onOpenJoin,
  onOpenTeacher,
  onOpenDemoStudent,
  onOpenProject,
}: LandingViewProps) {
  const [inviteCode, setInviteCode] = useState('DEMO-10A');

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = inviteCode.trim();
    if (!raw) {
      return;
    }
    let cleaned = raw.toUpperCase();
    try {
      if (raw.includes('invite=') || raw.includes('/join/')) {
        const parsed = new URL(raw.startsWith('http') ? raw : `https://example.com/${raw.replace(/^\/+/, '')}`);
        const inviteParam = parsed.searchParams.get('invite');
        if (inviteParam) {
          cleaned = inviteParam.trim().toUpperCase();
        } else if (parsed.pathname.startsWith('/join/')) {
          cleaned = parsed.pathname.slice('/join/'.length).trim().toUpperCase();
        }
      }
    } catch {
    }
    if (!cleaned) {
      return;
    }
    onOpenJoin(cleaned);
  }

  return (
    <div>
      <section className="hero-grid">
        <div className="hero-intro">
          <span className="badge badge-primary" style={{ marginBottom: '0.9rem' }}>
            <Compass size={14} aria-hidden="true" />
            Фасилитация вместо готовых ответов
          </span>
          <h1 className="hero-title">
            ИИ-наставник, который ведёт ученика к собственному исследованию
          </h1>
          <p className="hero-subtitle">
            Учитель отправляет ссылку классу, а ученик проходит 6 этапов работы - от
            постановки проблемы до проверки по ГОСТ - через наводящие вопросы без
            готовых текстов для списывания.
          </p>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenTeacher}
            >
              <GraduationCap size={18} aria-hidden="true" />
              Кабинет учителя
            </button>
            <button
              type="button"
              className="btn"
              onClick={onOpenDemoStudent}
            >
              <MessageSquareMore size={18} aria-hidden="true" />
              Открыть проект ученика (демо)
            </button>
            {savedProject && (
              <button
                type="button"
                className="btn btn-success"
                onClick={() => onOpenProject(savedProject.projectId)}
              >
                <ArrowRight size={18} aria-hidden="true" />
                Продолжить: {savedProject.topic.slice(0, 32)}
              </button>
            )}
          </div>
        </div>

        <div className="card" style={{ padding: '1.65rem' }}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: '0.45rem' }}>
            Вход ученика по приглашению учителя
          </h2>
          <p className="hint" style={{ marginBottom: '1rem' }}>
            Вставьте ссылку от руководителя проекта или введите код класса, чтобы создать
            карточку и начать работу.
          </p>

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="landing-invite-code">Код или ссылка приглашения</label>
              <input
                id="landing-invite-code"
                name="inviteCode"
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Например, DEMO-10A"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                required
              />
              <span className="hint">
                Для знакомства с платформой используйте код DEMO-10A.
              </span>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              <Link2 size={17} aria-hidden="true" />
              Перейти к регистрации проекта
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </form>
        </div>
      </section>

      <section aria-label="Быстрый переход к сценариям" className="quick-links-strip">
        <button
          type="button"
          className="quick-link-item"
          onClick={() => onOpenProject('proj-ivan')}
        >
          <div className="quick-link-head">
            <ShieldCheck size={18} color="var(--primary)" aria-hidden="true" />
            <span>Проверить защиту от списывания</span>
            <ArrowRight size={15} className="quick-link-arrow" aria-hidden="true" />
          </div>
          <span className="hint">
            Диалог Ивана Белова: запрос готового введения переводится в наводящие вопросы.
          </span>
        </button>

        <button
          type="button"
          className="quick-link-item"
          onClick={() => onOpenProject('proj-alisa')}
        >
          <div className="quick-link-head">
            <CheckCircle2 size={18} color="var(--success)" aria-hidden="true" />
            <span>Посмотреть карточку и ГОСТ-чекер</span>
            <ArrowRight size={15} className="quick-link-arrow" aria-hidden="true" />
          </div>
          <span className="hint">
            Проект Алисы Смирновой на 5-м этапе: структура работы и список литературы по ГОСТ.
          </span>
        </button>

        <button
          type="button"
          className="quick-link-item"
          onClick={onOpenTeacher}
        >
          <div className="quick-link-head">
            <GraduationCap size={18} color="var(--warning)" aria-hidden="true" />
            <span>Открыть сводки и метрики класса</span>
            <ArrowRight size={15} className="quick-link-arrow" aria-hidden="true" />
          </div>
          <span className="hint">
            Воронка удержания, сводка в 5 строк, LLM-as-judge связность и 12 автотестов.
          </span>
        </button>
      </section>
    </div>
  );
}
