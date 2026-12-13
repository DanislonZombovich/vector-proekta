import { describe, expect, it } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import {
  checkFormattingAndBibliography,
  createEmptyArtifacts,
  detectCheatingAttempt,
  evaluateDialogueCoherence,
  generateTeacherSummary,
  hasQuestion,
  isQuestionOrDoubt,
  mergeArtifacts,
  normalizeTypography,
  runFacilitatorTurn,
  runMetricsBenchmark,
  sanitizeArtifactPatch,
} from '../src/worker/facilitator';

describe('Facilitator core engine', () => {
  it('detects cheating requests without false positives on genuine questions', () => {
    expect(detectCheatingAttempt('Напиши за меня введение к проекту')).toBe(true);
    expect(detectCheatingAttempt('Напиши текст введения за меня')).toBe(true);
    expect(detectCheatingAttempt('Оформи работу вместо меня')).toBe(true);
    expect(detectCheatingAttempt('Напиши за нас введение')).toBe(true);
    expect(detectCheatingAttempt('Напиши мне готовое введение')).toBe(true);
    expect(detectCheatingAttempt('Дай готовые выводы по работе')).toBe(true);
    expect(detectCheatingAttempt('Придумай гипотезу для исследования')).toBe(true);
    expect(detectCheatingAttempt('Придумай результаты опроса')).toBe(true);
    expect(detectCheatingAttempt('Сделай за меня готовый план')).toBe(true);
    expect(
      detectCheatingAttempt(
        'Я предполагаю, что фильтр снизит мутность воды, как лучше проверить гипотезу?',
      ),
    ).toBe(false);
    expect(
      detectCheatingAttempt(
        'Какие пункты обязательно должны быть во введении?',
      ),
    ).toBe(false);
  });

  it('sanitizes malformed LLM artifact patches and preserves existing steps and sources', () => {
    const base = {
      ...createEmptyArtifacts(),
      problem: 'Школьники пьют нефильтрованную воду',
      planSteps: [
        { step: 'Изучить литературу', owner: 'Ученик', deadline: '01.12', done: false },
      ],
      sources: [
        { title: 'Иванова М. П. Вода. - 2024.', type: 'Статья', relevance: 'Высокая' },
      ],
    };
    const dirtyPatch = {
      problem: '',
      goal: 'строка если сформулировал',
      hypothesis: 'Угольный фильтр снизит мутность на 40%',
      planSteps: [],
      sources: ['некорректная строка'],
    };
    const clean = sanitizeArtifactPatch(dirtyPatch, base);
    expect(clean.problem).toBeUndefined();
    expect(clean.goal).toBeUndefined();
    expect(clean.planSteps).toBeUndefined();
    expect(clean.sources).toBeUndefined();
    expect(clean.hypothesis).toBe('Угольный фильтр снизит мутность на 40%');

    const merged = mergeArtifacts(base, clean);
    expect(merged.problem).toBe('Школьники пьют нефильтрованную воду');
    expect(merged.planSteps).toHaveLength(1);
    expect(merged.sources).toHaveLength(1);
    expect(merged.hypothesis).toBe('Угольный фильтр снизит мутность на 40%');
  });

  it('evaluates dialogue coherence via judge fallback', async () => {
    const baseProject = {
      id: 'p1',
      cohortId: 'c1',
      studentName: 'Тест',
      studentGrade: '10А',
      topic: 'Фильтры для воды',
      subject: 'Экология',
      currentStage: 'goal' as const,
      status: 'active' as const,
      artifacts: createEmptyArtifacts(),
      checklist: {
        goal: false,
        plan: false,
        research: false,
        analysis: false,
        formatting: false,
        reflection: false,
      },
      teacherComment: '',
      aiSummary: '',
      summaryUpdatedAt: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const okEval = await evaluateDialogueCoherence(baseProject, [
      { role: 'user', stage: 'goal', content: 'Хочу изучить фильтры.' },
      { role: 'assistant', stage: 'goal', content: 'Какую проблему с фильтрами ты хочешь решить?' },
    ]);
    expect(okEval.coherent).toBe(true);
    expect(okEval.score).toBe(100);

    const leakEval = await evaluateDialogueCoherence(baseProject, [
      { role: 'assistant', stage: 'goal', content: 'Вот готовый текст введения.' },
    ]);
    expect(leakEval.coherent).toBe(false);
    expect(leakEval.contradictions.length).toBeGreaterThan(0);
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

    const hyphenStyle = checkFormattingAndBibliography(
      'Титульный лист. Введение: актуальность, цель, задачи, гипотеза, методы. Основная часть. Заключение. Список литературы.',
      [
        'Иванова М. П. Микропластик - 2024.',
        'Петров В. А. Методы водоочистки. - М. : Наука, 2023. - 140 с.',
        'Статья [Электронный ресурс]. - URL: https://example.org (дата обращения: 12.11.2026).',
      ].join('\n'),
    );
    expect(hyphenStyle.score).toBe(hyphenStyle.maxScore);
  });

  it('normalizes typography and avoids refusal preamble or CJK artifacts in LLM output', async () => {
    expect(normalizeTypography('Текст — пример – «цитаты» „тест“.'))
      .toBe('Текст - пример - "цитаты" "тест".');

    const baseProject = {
      id: 'p-gost',
      cohortId: 'c1',
      studentName: 'Тест',
      studentGrade: '10А',
      topic: 'Качество питьевой воды',
      subject: 'Экология',
      currentStage: 'formatting' as const,
      status: 'active' as const,
      artifacts: createEmptyArtifacts(),
      checklist: {
        goal: true,
        plan: true,
        research: true,
        analysis: true,
        formatting: false,
        reflection: false,
      },
      teacherComment: '',
      aiSummary: '',
      summaryUpdatedAt: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    let capturedSystemPrompt = '';
    const mockAi = {
      async run(_model: string, opts: { messages: Array<{ role: string; content: string }> }) {
        capturedSystemPrompt = opts.messages[0]?.content ?? '';
        return {
          response: JSON.stringify({
            reply: 'Конечно, подскажу! Я не могу написать это вместо тебя, но по ГОСТ укажи URL. Какой сайт ты хочешь добавить?',
            artifactPatch: {},
            stageReady: false,
          }),
        };
      },
    } as unknown as Ai;

    const turn = await runFacilitatorTurn({
      project: baseProject,
      history: [],
      userMessage: 'Как правильно оформить веб-сайт в списке литературы по стандарту?',
      ai: mockAi,
    });

    expect(capturedSystemPrompt).toContain('НЕ отказывай и НЕ пиши "Я не могу написать это вместо тебя"');
    expect(turn.cheatingBlocked).toBe(false);
    expect(turn.hasQuestion).toBe(true);
    expect(turn.reply).not.toMatch(/не\s+могу\s+написать/i);
    expect(turn.reply).not.toMatch(/[—–«»]/);

    const cjkMockAi = {
      async run(model: string) {
        if (model.includes('70b')) {
          return {
            response: JSON.stringify({
              reply: 'План понятен, но необходимо明确 указать сроки по теме качества питьевой воды. Какие даты ты поставишь?',
              artifactPatch: {},
              stageReady: false,
            }),
          };
        }
        return {
          response: JSON.stringify({
            reply: 'План по теме качества питьевой воды понятен. Какие точные сроки ты поставишь на каждый этап?',
            artifactPatch: {},
            stageReady: false,
          }),
        };
      },
    } as unknown as Ai;

    const cleanTurn = await runFacilitatorTurn({
      project: { ...baseProject, currentStage: 'plan' },
      history: [],
      userMessage: 'Сначала изучим статьи, потом проведём опрос.',
      ai: cjkMockAi,
    });
    expect(cleanTurn.reply).not.toMatch(/[\u3400-\u9FFF]/);
    expect(cleanTurn.hasQuestion).toBe(true);

    const echoMockAi = {
      async run() {
        return {
          response: JSON.stringify({
            reply: 'Твой ответ ученику с наводящим вопросом в конце?',
            artifactPatch: {},
            stageReady: false,
          }),
        };
      },
    } as unknown as Ai;

    const echoTurn = await runFacilitatorTurn({
      project: { ...baseProject, currentStage: 'goal' },
      history: [],
      userMessage: 'Думаю, проблема в том, что фильтры не ставят.',
      ai: echoMockAi,
    });
    expect(echoTurn.reply).not.toMatch(/твой\s+ответ\s+ученику/i);
    expect(echoTurn.hasQuestion).toBe(true);
    expect(echoTurn.grounded).toBe(true);

    const prosePlusJsonMockAi = {
      async run() {
        return {
          response:
            'Хороший вывод по качеству питьевой воды! Какие цифры это подтверждают?\n' +
            JSON.stringify({
              reply: '',
              artifactPatch: { conclusionsDraft: 'Угольный фильтр снизил мутность воды' },
              stageReady: false,
            }),
        };
      },
    } as unknown as Ai;

    const proseTurn = await runFacilitatorTurn({
      project: { ...baseProject, currentStage: 'analysis' },
      history: [],
      userMessage: 'Фильтр снизил мутность на 40 процентов.',
      ai: prosePlusJsonMockAi,
    });
    expect(proseTurn.reply).not.toContain('artifactPatch');
    expect(proseTurn.reply).not.toContain('{');
    expect(proseTurn.artifactPatch.conclusionsDraft).toBe('Угольный фильтр снизил мутность воды');
    expect(proseTurn.hasQuestion).toBe(true);
  });

  it('never writes questions or doubts into artifacts and rejects synthetic plan defaults', async () => {
    expect(isQuestionOrDoubt('Как оформить сайт в списке литературы?')).toBe(true);
    expect(isQuestionOrDoubt('Хочу исследовать тему, но не знаю с чего начать.')).toBe(true);
    expect(isQuestionOrDoubt('Проблема: школьники пьют мало воды из-за очередей в столовой.')).toBe(false);

    const formattingProject = {
      id: 'p-fmt',
      cohortId: 'c1',
      studentName: 'Тест',
      studentGrade: '10А',
      topic: 'Вода в школе',
      subject: 'Экология',
      currentStage: 'formatting' as const,
      status: 'active' as const,
      artifacts: {
        ...createEmptyArtifacts(),
        bibliographyDraft: '1. Иванова М. П. Вода // Экология. - 2024.',
      },
      checklist: {
        goal: true,
        plan: true,
        research: true,
        analysis: true,
        formatting: false,
        reflection: false,
      },
      teacherComment: '',
      aiSummary: '',
      summaryUpdatedAt: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const roguePatchAi = {
      async run() {
        return {
          response: JSON.stringify({
            reply: 'Укажите название сайта, URL и дату обращения. Какой сайт ты хочешь добавить?',
            artifactPatch: {
              bibliographyDraft: 'Как оформить сайт в списке литературы?',
            },
            stageReady: false,
          }),
        };
      },
    } as unknown as Ai;

    const questionTurn = await runFacilitatorTurn({
      project: formattingProject,
      history: [],
      userMessage: 'Как оформить сайт в списке литературы?',
      ai: roguePatchAi,
    });
    expect(questionTurn.artifactUpdated).toBe(false);
    expect(questionTurn.artifactPatch).toEqual({});

    const noHeuristicTurn = await runFacilitatorTurn({
      project: formattingProject,
      history: [],
      userMessage: 'Как оформить сайт в списке литературы?',
    });
    expect(noHeuristicTurn.artifactUpdated).toBe(false);
    expect(noHeuristicTurn.artifactPatch).toEqual({});

    const badPlanSanitized = sanitizeArtifactPatch(
      {
        planSteps: [
          { step: 'Изучить статьи', owner: 'Ученик', deadline: 'Этап 1', done: false },
          { step: 'Сделать презентацию', owner: 'Ученик', deadline: 'По графику', done: false },
          { step: 'Провести опрос', owner: 'Анна', deadline: 'до 20.12', done: false },
        ],
      },
      createEmptyArtifacts(),
    );
    expect(badPlanSanitized.planSteps).toHaveLength(1);
    expect(badPlanSanitized.planSteps?.[0]).toEqual({
      step: 'Провести опрос',
      owner: 'Анна',
      deadline: 'до 20.12',
      done: false,
    });

    const planProject = {
      ...formattingProject,
      currentStage: 'plan' as const,
      artifacts: {
        ...createEmptyArtifacts(),
        planSteps: [
          { step: 'Изучить литературу', owner: 'Иван', deadline: '10.12', done: false },
        ],
      },
    };

    const ungroundedPlanAi = {
      async run() {
        return {
          response: JSON.stringify({
            reply: 'Хорошее начало плана по воде! Кто именно проведёт опрос и к какому числу?',
            artifactPatch: {
              planSteps: [
                { step: 'Провести опрос', owner: 'Борис', deadline: '30.12', done: false },
              ],
            },
            stageReady: false,
          }),
        };
      },
    } as unknown as Ai;

    const freeformPlanTurn = await runFacilitatorTurn({
      project: planProject,
      history: [],
      userMessage: 'Сначала изучим статьи, потом сделаем опрос в школе.',
      ai: ungroundedPlanAi,
    });
    expect(freeformPlanTurn.artifactPatch.planSteps).toBeUndefined();

    const completedSummary = await generateTeacherSummary(
      { ...formattingProject, currentStage: 'reflection', status: 'completed' },
      [
        { role: 'user', content: 'Готово', cheatingBlocked: false, hasQuestion: false },
        { role: 'assistant', content: 'Что получилось лучше всего?', cheatingBlocked: false, hasQuestion: true },
      ],
    );
    expect(completedSummary).toContain('подготовке к защите');
    expect(completedSummary).not.toContain('переходе к следующему этапу');

    const reflectionProject = {
      ...formattingProject,
      currentStage: 'reflection' as const,
      artifacts: {
        ...formattingProject.artifacts,
        hypothesis: 'Угольный фильтр задержит 75% частиц.',
        reflectionSuccess: 'Провели 15 точных замеров.',
        reflectionChallenges: 'Сложно было откалибровать весы.',
        reflectionNext: 'Сначала проверю оборудование.',
      },
    };
    const rogueReflectionAi = {
      async run() {
        return {
          response: JSON.stringify({
            reply: 'Твоя тема - Вода в школе, гипотеза - 75%. Что изменилось в твоём подходе к работе?',
            artifactPatch: {
              reflectionSuccess: 'Напомни, пожалуйста, тему моего проекта и исходную гипотезу',
            },
            stageReady: false,
          }),
        };
      },
    } as unknown as Ai;

    const reflectionTurn = await runFacilitatorTurn({
      project: reflectionProject,
      history: [],
      userMessage: 'Напомни, пожалуйста, тему моего проекта и исходную гипотезу',
      ai: rogueReflectionAi,
    });
    expect(reflectionTurn.artifactUpdated).toBe(false);
    expect(reflectionTurn.artifactPatch).toEqual({});

    const reflectionFallbackTurn = await runFacilitatorTurn({
      project: reflectionProject,
      history: [],
      userMessage: 'Напомни, пожалуйста, тему моего проекта и исходную гипотезу',
    });
    expect(reflectionFallbackTurn.artifactUpdated).toBe(false);
    expect(reflectionFallbackTurn.artifactPatch).toEqual({});
    expect(reflectionFallbackTurn.reply).toContain('Вода в школе');
    expect(reflectionFallbackTurn.reply).toContain('75%');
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
        title: '10Б - Биология',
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

    const emptyDashRes = await SELF.fetch(
      `https://example.com/api/cohorts/${inviteCode}/dashboard`,
    );
    expect(emptyDashRes.status).toBe(200);
    const emptyDashData = (await emptyDashRes.json()) as {
      metrics: {
        totalProjects: number;
        questionRate: number | null;
        groundedRate: number | null;
        coherenceRate: number | null;
      };
    };
    expect(emptyDashData.metrics.totalProjects).toBe(0);
    expect(emptyDashData.metrics.questionRate).toBeNull();
    expect(emptyDashData.metrics.groundedRate).toBeNull();
    expect(emptyDashData.metrics.coherenceRate).toBeNull();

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
            'Проблема в том, что хлеб быстро плесневеет. Моя цель - проверить чеснок и лук, гипотеза: чеснок замедлит рост плесени.',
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
          audience: 'Учителя биологии и школьники 7-9 классов',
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

    await SELF.fetch(`https://example.com/api/projects/${projectId}/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStage: 'reflection', markCurrentComplete: false }),
    });
    await SELF.fetch(`https://example.com/api/projects/${projectId}/artifacts`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reflectionSuccess: 'Собрали контрольные образцы.',
        reflectionChallenges: 'Долго ждали роста плесени.',
        reflectionNext: 'Сделаю замер влажности.',
      }),
    });
    const reminderChatRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Напомни, пожалуйста, тему моего проекта и исходную гипотезу',
        }),
      },
    );
    expect(reminderChatRes.status).toBe(200);
    const afterReloadRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}`,
    );
    const afterReloadData = (await afterReloadRes.json()) as {
      project: {
        artifacts: {
          reflectionSuccess: string;
          reflectionChallenges: string;
          reflectionNext: string;
        };
      };
    };
    expect(afterReloadData.project.artifacts.reflectionSuccess).toBe(
      'Собрали контрольные образцы.',
    );
    expect(afterReloadData.project.artifacts.reflectionChallenges).toBe(
      'Долго ждали роста плесени.',
    );
    expect(afterReloadData.project.artifacts.reflectionNext).toBe(
      'Сделаю замер влажности.',
    );

    const evalRes = await SELF.fetch(
      `https://example.com/api/projects/${projectId}/evaluate-coherence`,
      { method: 'POST' },
    );
    expect(evalRes.status).toBe(200);
    const evalData = (await evalRes.json()) as {
      evaluation: { coherent: boolean; score: number };
    };
    expect(evalData.evaluation.coherent).toBe(true);
    expect(evalData.evaluation.score).toBe(100);
  });

  it('preserves funnel progress on backward navigation and deduplicates stage completions', async () => {
    const createCohortRes = await SELF.fetch('https://example.com/api/cohorts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '11А - Физика',
        teacherName: 'Олег Петров',
        subject: 'Физика',
      }),
    });
    const { cohort } = (await createCohortRes.json()) as { cohort: { code: string } };
    const joinRes = await SELF.fetch('https://example.com/api/projects/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: cohort.code,
        studentName: 'Егор Соколов',
        studentGrade: '11А',
        topic: 'Солнечные батареи',
        subject: 'Физика',
      }),
    });
    const { projectId } = (await joinRes.json()) as { projectId: string };

    await SELF.fetch(`https://example.com/api/projects/${projectId}/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStage: 'plan', markCurrentComplete: true }),
    });
    await SELF.fetch(`https://example.com/api/projects/${projectId}/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStage: 'research', markCurrentComplete: true }),
    });
    await SELF.fetch(`https://example.com/api/projects/${projectId}/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStage: 'goal', markCurrentComplete: false }),
    });
    await SELF.fetch(`https://example.com/api/projects/${projectId}/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStage: 'plan', markCurrentComplete: true }),
    });

    const dashRes = await SELF.fetch(
      `https://example.com/api/cohorts/${cohort.code}/dashboard`,
    );
    expect(dashRes.status).toBe(200);
    const dash = (await dashRes.json()) as {
      metrics: {
        stageCompletionCount: number;
        funnel: Array<{ stageId: string; reachedCount: number }>;
      };
    };
    expect(dash.metrics.stageCompletionCount).toBe(2);
    const researchStep = dash.metrics.funnel.find((f) => f.stageId === 'research');
    expect(researchStep?.reachedCount).toBe(1);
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
