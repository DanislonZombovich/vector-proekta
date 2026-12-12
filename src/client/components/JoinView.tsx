import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Link2, UserCheck } from 'lucide-react';
import { CohortRecord } from '../../shared/types';
import { fetchCohortByCode, joinProjectByInvite } from '../api';

interface JoinViewProps {
  initialCode: string;
  onJoined: (projectId: string) => void;
  onBack: () => void;
}

export function JoinView({ initialCode, onJoined, onBack }: JoinViewProps) {
  const [inviteCode, setInviteCode] = useState(initialCode);
  const [cohort, setCohort] = useState<CohortRecord | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentGrade, setStudentGrade] = useState('10А');
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('Индивидуальный проект');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    const code = inviteCode.trim().toUpperCase();
    if (code.length < 3) {
      setCohort(null);
      return;
    }
    let active = true;
    fetchCohortByCode(code)
      .then((res) => {
        if (!active) return;
        setCohort(res.cohort);
        setLookupError('');
        setSubject(res.cohort.subject);
      })
      .catch((err: Error) => {
        if (!active) return;
        setCohort(null);
        setLookupError(err.message);
      });
    return () => {
      active = false;
    };
  }, [inviteCode]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError('');
    setSubmitting(true);
    try {
      const res = await joinProjectByInvite({
        inviteCode: inviteCode.trim().toUpperCase(),
        studentName: studentName.trim(),
        studentGrade: studentGrade.trim(),
        topic: topic.trim(),
        subject: subject.trim(),
      });
      onJoined(res.projectId);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Не удалось создать проект',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ maxWidth: '640px', margin: '0 auto' }}>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={onBack}
        style={{ marginBottom: '0.75rem' }}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        На главную
      </button>

      <div className="card" style={{ padding: '1.75rem' }}>
        <span className="badge badge-primary" style={{ marginBottom: '0.75rem' }}>
          <Link2 size={14} aria-hidden="true" />
          Приглашение от учителя
        </span>
        <h1 style={{ fontSize: '1.5rem', marginBottom: '0.4rem' }}>
          Регистрация проекта ученика
        </h1>
        <p className="hint" style={{ marginBottom: '1.25rem' }}>
          После регистрации ваш проект автоматически появится в кабинете учителя, а
          ИИ-наставник поможет сформулировать цель, гипотезу и план работы.
        </p>

        {cohort && (
          <div
            className="badge badge-success"
            style={{
              display: 'flex',
              borderRadius: 'var(--radius-sm)',
              padding: '0.65rem 0.9rem',
              marginBottom: '1.25rem',
            }}
          >
            <UserCheck size={16} aria-hidden="true" />
            <span>
              Класс: <strong>{cohort.title}</strong> · Руководитель:{' '}
              <strong>{cohort.teacherName}</strong>
            </span>
          </div>
        )}

        {lookupError && (
          <div role="alert" className="alert-banner">
            {lookupError}
          </div>
        )}

        {submitError && (
          <div role="alert" className="alert-banner">
            {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="join-code">Код приглашения</label>
            <input
              id="join-code"
              name="inviteCode"
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="student-name">Имя и фамилия ученика</label>
            <input
              id="student-name"
              name="studentName"
              type="text"
              autoComplete="name"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Например, Софья Морозова"
              required
              minLength={2}
            />
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1.6fr',
              gap: '0.9rem',
            }}
          >
            <div className="form-group">
              <label htmlFor="student-grade">Класс</label>
              <input
                id="student-grade"
                name="studentGrade"
                type="text"
                value={studentGrade}
                onChange={(e) => setStudentGrade(e.target.value)}
                placeholder="10А"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="project-subject">Предмет / направление</label>
              <input
                id="project-subject"
                name="subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Биология, информатика..."
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="project-topic">Предварительная тема проекта</label>
            <textarea
              id="project-topic"
              name="topic"
              rows={2}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Например, Влияние освещения в классе на утомляемость школьников"
              required
              minLength={3}
            />
            <span className="hint">
              Тему можно будет уточнить вместе с наставником на первом этапе.
            </span>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting || !cohort}
          >
            {submitting ? 'Создаём рабочее пространство...' : 'Начать работу с наставником'}
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
