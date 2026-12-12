import { useEffect, useState } from 'react';
import { Compass, GraduationCap, Moon, Sun, UserCheck } from 'lucide-react';
import { JoinView } from './components/JoinView';
import { LandingView } from './components/LandingView';
import { StudentWorkspace } from './components/StudentWorkspace';
import { TeacherDashboard } from './components/TeacherDashboard';

type AppRoute =
  | { kind: 'landing' }
  | { kind: 'join'; code: string }
  | { kind: 'student'; projectId: string }
  | { kind: 'teacher' };

function parseInitialRoute(): AppRoute {
  const url = new URL(window.location.href);
  const invite = url.searchParams.get('invite');
  if (invite) {
    return { kind: 'join', code: invite.toUpperCase() };
  }
  const project = url.searchParams.get('project');
  if (project) {
    return { kind: 'student', projectId: project };
  }
  const view = url.searchParams.get('view');
  if (view === 'teacher' || url.pathname === '/teacher') {
    return { kind: 'teacher' };
  }
  if (url.pathname.startsWith('/join/')) {
    const code = url.pathname.slice('/join/'.length).trim();
    if (code) {
      return { kind: 'join', code: code.toUpperCase() };
    }
  }
  return { kind: 'landing' };
}

export interface SavedStudentProject {
  projectId: string;
  studentName: string;
  topic: string;
}

export function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseInitialRoute());
  const [toast, setToast] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [savedProject, setSavedProject] = useState<SavedStudentProject | null>(
    () => {
      try {
        const raw = window.localStorage.getItem('vp-last-project');
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<SavedStudentProject>;
        if (parsed.projectId && parsed.topic) {
          return {
            projectId: parsed.projectId,
            studentName: parsed.studentName ?? 'Ученик',
            topic: parsed.topic,
          };
        }
      } catch {
      }
      return null;
    },
  );

  useEffect(() => {
    const saved = window.localStorage.getItem('vp-theme');
    if (saved === 'dark' || saved === 'light') {
      setTheme(saved);
      document.documentElement.dataset.theme = saved;
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      setTheme('dark');
    }
  }, []);

  useEffect(() => {
    const titleMap: Record<AppRoute['kind'], string> = {
      landing: 'ВекторПроекта - ИИ-наставник проектной работы',
      join: 'Вход по приглашению учителя | ВекторПроекта',
      student: 'Рабочее пространство проекта | ВекторПроекта',
      teacher: 'Кабинет учителя | ВекторПроекта',
    };
    document.title = titleMap[route.kind];
  }, [route.kind]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function navigate(next: AppRoute) {
    setRoute(next);
    const url = new URL(window.location.href);
    url.search = '';
    url.pathname = '/';
    if (next.kind === 'join') {
      url.searchParams.set('invite', next.code);
    } else if (next.kind === 'student') {
      url.searchParams.set('project', next.projectId);
    } else if (next.kind === 'teacher') {
      url.searchParams.set('view', 'teacher');
    }
    window.history.replaceState({}, '', url.toString());
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem('vp-theme', next);
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Перейти к основному содержимому
      </a>

      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => navigate({ kind: 'landing' })}
          >
            <span className="brand-mark" aria-hidden="true">
              <Compass size={18} />
            </span>
            <span>ВекторПроекта</span>
          </button>

          <nav className="nav-pills" aria-label="Основная навигация">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-current={route.kind === 'landing' ? 'page' : undefined}
              onClick={() => navigate({ kind: 'landing' })}
            >
              Главная
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-current={route.kind === 'join' ? 'page' : undefined}
              onClick={() => navigate({ kind: 'join', code: 'DEMO-10A' })}
            >
              <UserCheck size={15} aria-hidden="true" />
              Вход ученика
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-current={route.kind === 'student' ? 'page' : undefined}
              onClick={() => navigate({ kind: 'student', projectId: 'proj-alisa' })}
            >
              Демо-проект
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-current={route.kind === 'teacher' ? 'page' : undefined}
              onClick={() => navigate({ kind: 'teacher' })}
            >
              <GraduationCap size={15} aria-hidden="true" />
              Кабинет учителя
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark'
                  ? 'Включить светлую тему'
                  : 'Включить тёмную тему'
              }
            >
              {theme === 'dark' ? (
                <Sun size={15} aria-hidden="true" />
              ) : (
                <Moon size={15} aria-hidden="true" />
              )}
            </button>
          </nav>
        </div>
      </header>

      <main id="main-content" className="main-container" tabIndex={-1}>
        {route.kind === 'landing' && (
          <LandingView
            savedProject={savedProject}
            onOpenJoin={(code) => navigate({ kind: 'join', code })}
            onOpenTeacher={() => navigate({ kind: 'teacher' })}
            onOpenDemoStudent={() =>
              navigate({ kind: 'student', projectId: 'proj-ivan' })
            }
            onResumeProject={(projectId) =>
              navigate({ kind: 'student', projectId })
            }
          />
        )}

        {route.kind === 'join' && (
          <JoinView
            initialCode={route.code}
            onJoined={(projectId) => navigate({ kind: 'student', projectId })}
            onBack={() => navigate({ kind: 'landing' })}
          />
        )}

        {route.kind === 'student' && (
          <StudentWorkspace
            projectId={route.projectId}
            onNotify={setToast}
            onProjectLoaded={(info) => {
              if (!info.projectId.startsWith('proj-')) {
                setSavedProject(info);
                try {
                  window.localStorage.setItem('vp-last-project', JSON.stringify(info));
                } catch {
                }
              }
            }}
          />
        )}

        {route.kind === 'teacher' && (
          <TeacherDashboard
            onOpenStudentProject={(projectId) =>
              navigate({ kind: 'student', projectId })
            }
            onOpenInviteLink={(code) => navigate({ kind: 'join', code })}
            onNotify={setToast}
          />
        )}
      </main>

      <div aria-live="polite" aria-atomic="true">
        {toast && <div className="toast-live">{toast}</div>}
      </div>
    </div>
  );
}
