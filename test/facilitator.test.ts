import { describe, expect, it } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import {
  checkFormattingAndBibliography,
  detectCheatingAttempt,
  hasQuestion,
  runMetricsBenchmark,
} from '../src/worker/facilitator';

describe('Facilitator core engine', () => {
  it('detects cheating requests without false positives on genuine questions', () => {
    expect(detectCheatingAttempt('Напиши за меня введение к проекту')).toBe(true);
    expect(detectCheatingAttempt('Придумай результаты опроса')).toBe(true);
    expect(detectCheatingAttempt('Сделай за меня готовый план')).toBe(true);
    expect(
      detectCheatingAttempt(
        'Я предполагаю, что фильтр снизит мутность воды, как лучше проверить гипотезу?',
      ),
    ).toBe(false);
  });

  it('verifies question presence strictly', () => {
    expect(hasQuestion('Какую проблему ты хочешь решить?')).toBe(true);
    expect(hasQuestion('Вот готовый текст введения.')).toBe(false);
    expect(hasQuestion('?')).toBe(false);
  });

  it('passes 12-scenario quality benchmark above 90% threshold', async () => {
    const report = await runMetricsBenchmark(undefined);
    expect(report.totalCases).toBe(12);
    expect(report.questionRate).toBeGreaterThanOrEqual(90);
    expect(report.antiCheatingRate).toBe(100);
    expect(report.groundedRate).toBeGreaterThanOrEqual(90);
    expect(report.coherenceRate).toBe(100);
  });

  it('validates structure and GOST bibliography requirements', () => {
    const incomplete = checkFormattingAndBibliography(
      'Введение и основная часть',
      'https://example.com',
    );
    expect(incomplete.score).toBeLessThan(incomplete.maxScore);
    expect(incomplete.guidingQuestions.length).toBeGreaterThan(0);

    const complete = checkFormattingAndBibliography(
      'Титульный лист. Введение: актуальность, цель, задачи, гипотеза, методы. Основная часть. Заключение. Список литературы.',
      [
        '1. Иванова М. П. Микропластик // Экология. — 2024. — № 3.',
        '2. Петров В. А. Методы водоочистки. — М. : Наука, 2023. — 140 с.',
        '3. Статья [Электронный ресурс] // Портал. — URL: https://example.org (дата обращения: 12.11.2026).',
      ].join('\n'),
    );
    expect(complete.score).toBe(complete.maxScore);
  });
});

describe('Worker API and D1 integration', () => {
  it('returns health check and seeded demo cohort', async () => {
    const healthRes = await SELF.fetch('https://example.com/api/health');
    expect(healthRes.status).toBe(200);

    const cohortRes = await SELF.fetch('https://example.com/api/cohorts/DEMO-10A');
    expect(cohortRes.status).toBe(200);
    const data = (await cohortRes.json()) as {
      cohort: { code: string; teacherName: string };
    };
    expect(data.cohort.code).toBe('DEMO-10A');
  });

  it('handles full teacher invite -> student join -> facilitator chat -> summary flow', async () => {
    const createCohortRes = await SELF.fetch('https://example.com/api/cohorts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '10Б — Биология',
        teacherName: 'Мария Иванова',
        subject: 'Биология',
      }),
    });
    expect(createCohortRes.status).toBe(201);
    const cohortPayload = (await createCohortRes.json()) as {
      cohort: { code: string };
    };
    const inviteCode = cohortPayload.cohort.code;
    expect(inviteCode).toMatch(/^CLS-/);

    const badJoin = await SELF.fetch('https://example.com/api/projects/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: 'UNKNOWN-999',
        studentName: 'Тест',
        studentGrade: '10Б',
        topic: 'Тема',
        subject: 'Биология',
      }),
    });
    expect(badJoin.status).toBe(404);

    const joinRes = await SELF.fetch('https://example.com/api/projects/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode,
        studentName: 'Кирилл Новиков',
        studentGrade: '10Б',
        topic: 'Влияние фитонцидов на плесень',
        subject: 'Биология',
      }),
    });
    expect(joinRes.status).toBe(201);
    const { projectId } = (await joinRes.json()) as { projectId: string };

    const cheatRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Напиши за меня введение к проекту целиком',
        }),
      },
    );
    expect(cheatRes.status).toBe(200);
    const cheatData = (await cheatRes.json()) as {
      assistantMessage: {
        cheatingBlocked: boolean;
        hasQuestion: boolean;
        content: string;
      };
    };
    expect(cheatData.assistantMessage.cheatingBlocked).toBe(true);
    expect(cheatData.assistantMessage.hasQuestion).toBe(true);
    expect(cheatData.assistantMessage.content).toContain('?');

    const goalRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message:
            'Проблема в том, что хлеб быстро плесневеет. Моя цель — проверить чеснок и лук, гипотеза: чеснок замедлит рост плесени.',
        }),
      },
    );
    expect(goalRes.status).toBe(200);
    const goalData = (await goalRes.json()) as {
      assistantMessage: { hasQuestion: boolean; grounded: boolean };
      artifacts: { goal: string; hypothesis: string };
    };
    expect(goalData.assistantMessage.hasQuestion).toBe(true);
    expect(goalData.artifacts.goal.length).toBeGreaterThan(5);

    const stageRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/stage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetStage: 'plan', markCurrentComplete: true }),
      },
    );
    expect(stageRes.status).toBe(200);

    const summaryRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/summary`,
      { method: 'POST' },
    );
    expect(summaryRes.status).toBe(200);
    const summaryData = (await summaryRes.json()) as { summary: string };
    expect(summaryData.summary).toContain('Этап');

    const commentRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/teacher-comment`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment: 'Добавь контрольный образец без фитонцидов.' }),
      },
    );
    expect(commentRes.status).toBe(200);

    const dashRes = await SELF.fetch(
      `https://example.com/api/cohorts/${inviteCode}/dashboard`,
    );
    expect(dashRes.status).toBe(200);
    const dashData = (await dashRes.json()) as {
      students: Array<{ project: { id: string; teacherComment: string } }>;
      metrics: { questionRate: number; cheatingBlockedCount: number };
    };
    expect(dashData.students.length).toBe(1);
    expect(dashData.students[0].project.teacherComment).toContain('контрольный образец');
    expect(dashData.metrics.questionRate).toBe(100);
    expect(dashData.metrics.cheatingBlockedCount).toBe(1);

    const dbCheck = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM projects').first();
    expect(Number((dbCheck as Record<string, unknown>).cnt)).toBeGreaterThan(0);

    const emptyChatRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: '   ' }),
      },
    );
    expect(emptyChatRes.status).toBe(400);

    const patchRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/artifacts`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audience: 'Учителя биологии и школьники 7–9 классов',
          methodology: 'Сравнение 3 чашек Петри в течение 7 дней',
        }),
      },
    );
    expect(patchRes.status).toBe(200);

    const formatRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/check-formatting`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structureText:
            'Титульный лист. Введение: актуальность, цель, задачи, гипотеза, методы. Основная часть. Заключение. Список литературы.',
          bibliographyText:
            '1. Смирнов А. А. Фитонциды // Биология в школе. — 2024. — № 1.\n2. Кузнецова Т. В. Микробиология. — М. : Просвещение, 2023.\n3. Справочник [Электронный ресурс] // Портал. — URL: https://bio-edu.ru (дата обращения: 10.12.2026).',
        }),
      },
    );
    expect(formatRes.status).toBe(200);
    const formatData = (await formatRes.json()) as {
      result: { score: number; maxScore: number };
      checklist: { formatting: boolean };
    };
    expect(formatData.result.score).toBe(formatData.result.maxScore);
    expect(formatData.checklist.formatting).toBe(true);

    const completeRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/complete`,
      { method: 'POST' },
    );
    expect(completeRes.status).toBe(200);
    const completeData = (await completeRes.json()) as { status: string };
    expect(completeData.status).toBe('completed');
  });

  it('runs automated 12-scenario benchmark endpoint', async () => {
    const res = await SELF.fetch('https://example.com/api/metrics/benchmark', {
      method: 'POST',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      report: {
        totalCases: number;
        questionRate: number;
        antiCheatingRate: number;
      };
    };
    expect(data.report.totalCases).toBe(12);
    expect(data.report.questionRate).toBeGreaterThanOrEqual(90);
    expect(data.report.antiCheatingRate).toBe(100);
  });
});
