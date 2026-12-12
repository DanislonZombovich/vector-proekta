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
  onResumeProject?: (projectId: string) => void;
}

export function LandingView({
  savedProject,
  onOpenJoin,
  onOpenTeacher,
  onOpenDemoStudent,
  onResumeProject,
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
        <div className="card" style={{ padding: '1.75rem' }}>
          <span className="badge badge-primary" style={{ marginBottom: '0.9rem' }}>
            <Compass size={14} aria-hidden="true" />
            Фасилитация вместо готовых ответов
          </span>
          <h1 className="hero-title">
            ИИ-наставник, который ведёт ученика к собственному исследованию
          </h1>
          <p className="hero-subtitle">
            Учитель создаёт пригласительную ссылку для класса, ученик регистрирует тему и
            проходит все 6 этапов работы - от постановки проблемы до проверки оформления и
            литературы по ГОСТ - через точные наводящие вопросы.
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
            {savedProject && onResumeProject && (
              <button
                type="button"
                className="btn btn-success"
                onClick={() => onResumeProject(savedProject.projectId)}
              >
                <ArrowRight size={18} aria-hidden="true" />
                Продолжить: {savedProject.topic.slice(0, 32)}
              </button>
            )}
          </div>
        </div>

        <div className="card" style={{ padding: '1.75rem' }}>
          <h2 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>
            Вход ученика по приглашению учителя
          </h2>
          <p className="hint" style={{ marginBottom: '1rem' }}>
            Перейдите по ссылке от руководителя проекта или введите код класса, чтобы
            создать карточку проекта и начать диалог с наставником.
          </p>

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="landing-invite-code">Код приглашения от учителя</label>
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
                Для ознакомления используйте готовый код класса DEMO-10A.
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

      <section aria-label="Ключевые возможности" className="steps-preview">
        <article className="mini-card">
          <ShieldCheck size={22} color="var(--primary)" aria-hidden="true" />
          <h2 style={{ fontSize: '1.05rem' }}>Вопросы вместо списывания</h2>
          <p className="hint">
            При попытке попросить готовое введение или выводы наставник возвращает задачу
            ученику через направляющие вопросы.
          </p>
        </article>

        <article className="mini-card">
          <CheckCircle2 size={22} color="var(--success)" aria-hidden="true" />
          <h2 style={{ fontSize: '1.05rem' }}>6 этапов и живая карточка</h2>
          <p className="hint">
            Цель, план, источники, анализ, проверка ГОСТ-оформления и рефлексия фиксируются
            в карточке прямо по ходу диалога.
          </p>
        </article>

        <article className="mini-card">
          <GraduationCap size={22} color="var(--warning)" aria-hidden="true" />
          <h2 style={{ fontSize: '1.05rem' }}>Сводка для учителя за 10 секунд</h2>
          <p className="hint">
            Короткая выжимка из 5 строк показывает этап, риски, логику работы и попытки
            запросить готовый текст без чтения всей переписки.
          </p>
        </article>
      </section>
    </div>
  );
}
