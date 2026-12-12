import { Hono } from 'hono';
import { z } from 'zod';
import {
  ProjectArtifacts,
  STAGES,
  STAGE_INDEX,
  StageChecklist,
  StageId,
} from '../shared/types';
import {
  ensureSchemaAndSeed,
  getCohortDashboardData,
  mapCohortRow,
  mapMessageRow,
  mapProjectRow,
} from './db';
import {
  checkFormattingAndBibliography,
  createEmptyArtifacts,
  evaluateDialogueCoherence,
  evaluateStageReadiness,
  generateTeacherSummary,
  mergeArtifacts,
  runFacilitatorTurn,
  runMetricsBenchmark,
} from './facilitator';

const app = new Hono<{ Bindings: Env }>();

const createCohortSchema = z.object({
  title: z.string().trim().min(2).max(120),
  teacherName: z.string().trim().min(2).max(100),
  subject: z.string().trim().min(2).max(80),
});

const joinProjectSchema = z.object({
  inviteCode: z.string().trim().min(3).max(40),
  studentName: z.string().trim().min(2).max(100),
  studentGrade: z.string().trim().min(1).max(20),
  topic: z.string().trim().min(3).max(200),
  subject: z.string().trim().min(2).max(80),
});

const chatSchema = z.object({
  message: z.string().trim().min(1).max(2500),
});

const stageChangeSchema = z.object({
  targetStage: z.enum([
    'goal',
    'plan',
    'research',
    'analysis',
    'formatting',
    'reflection',
  ]),
  markCurrentComplete: z.boolean().optional(),
});

const formattingCheckSchema = z.object({
  structureText: z.string().max(8000),
  bibliographyText: z.string().max(8000),
});

const teacherCommentSchema = z.object({
  comment: z.string().trim().max(1500),
});

const artifactsPatchSchema = z.object({
  problem: z.string().max(1500).optional(),
  goal: z.string().max(1500).optional(),
  hypothesis: z.string().max(1500).optional(),
  audience: z.string().max(1000).optional(),
  methodology: z.string().max(1500).optional(),
  findings: z.string().max(2500).optional(),
  conclusionsDraft: z.string().max(2500).optional(),
  structureNotes: z.string().max(3000).optional(),
  bibliographyDraft: z.string().max(4000).optional(),
  reflectionSuccess: z.string().max(1500).optional(),
  reflectionChallenges: z.string().max(1500).optional(),
  reflectionNext: z.string().max(1500).optional(),
  planSteps: z
    .array(
      z.object({
        step: z.string().min(1).max(300),
        owner: z.string().min(1).max(100),
        deadline: z.string().min(1).max(40),
        done: z.boolean(),
      }),
    )
    .optional(),
  sources: z
    .array(
      z.object({
        title: z.string().min(1).max(400),
        type: z.string().min(1).max(80),
        relevance: z.string().min(1).max(160),
      }),
    )
    .optional(),
});

function generateInviteCode(): string {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  return `CLS-${hex}`;
}

app.use('/api/*', async (c, next) => {
  await ensureSchemaAndSeed(c.env.DB);
  await next();
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: 'api error',
      error: err instanceof Error ? err.message : String(err),
      path: new URL(c.req.url).pathname,
    }),
  );
  return c.json({ error: 'Внутренняя ошибка сервера' }, 500);
});

app.get('/api/health', (c) => {
  return c.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/cohorts', async (c) => {
  const rows = await c.env.DB.prepare(
    'SELECT * FROM cohorts ORDER BY created_at DESC',
  ).all();
  const cohorts = (rows.results ?? []).map((r) =>
    mapCohortRow(r as Record<string, unknown>),
  );
  return c.json({ cohorts });
});

app.post('/api/cohorts', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createCohortSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Проверьте заполнение полей класса' }, 400);
  }
  const id = crypto.randomUUID();
  const code = generateInviteCode();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO cohorts (id, code, title, teacher_name, subject, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(
      id,
      code,
      parsed.data.title,
      parsed.data.teacherName,
      parsed.data.subject,
      now,
    )
    .run();

  return c.json(
    {
      cohort: {
        id,
        code,
        title: parsed.data.title,
        teacherName: parsed.data.teacherName,
        subject: parsed.data.subject,
        createdAt: now,
      },
    },
    201,
  );
});

app.get('/api/cohorts/:code', async (c) => {
  const code = c.req.param('code').trim().toUpperCase();
  const row = await c.env.DB.prepare('SELECT * FROM cohorts WHERE UPPER(code) = ?')
    .bind(code)
    .first();
  if (!row) {
    return c.json({ error: 'Пригласительная ссылка не найдена' }, 404);
  }
  return c.json({ cohort: mapCohortRow(row as Record<string, unknown>) });
});

app.get('/api/cohorts/:code/dashboard', async (c) => {
  const code = c.req.param('code').trim().toUpperCase();
  const row = await c.env.DB.prepare('SELECT * FROM cohorts WHERE UPPER(code) = ?')
    .bind(code)
    .first();
  if (!row) {
    return c.json({ error: 'Класс не найден' }, 404);
  }
  const cohort = mapCohortRow(row as Record<string, unknown>);
  const dashboard = await getCohortDashboardData(c.env.DB, cohort.id);
  return c.json({ cohort, ...dashboard });
});

app.post('/api/projects/join', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = joinProjectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Заполните имя, класс и тему проекта' }, 400);
  }

  const code = parsed.data.inviteCode.toUpperCase();
  const cohortRow = await c.env.DB.prepare(
    'SELECT * FROM cohorts WHERE UPPER(code) = ?',
  )
    .bind(code)
    .first();

  if (!cohortRow) {
    return c.json({ error: 'Неверный код приглашения от учителя' }, 404);
  }

  const cohort = mapCohortRow(cohortRow as Record<string, unknown>);
  const projectId = crypto.randomUUID();
  const now = new Date().toISOString();
  const artifacts = createEmptyArtifacts();
  const checklist: StageChecklist = {
    goal: false,
    plan: false,
    research: false,
    analysis: false,
    formatting: false,
    reflection: false,
  };

  await c.env.DB.prepare(
    `INSERT INTO projects (
      id, cohort_id, student_name, student_grade, topic, subject,
      current_stage, status, artifacts_json, checklist_json,
      teacher_comment, ai_summary, summary_updated_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      projectId,
      cohort.id,
      parsed.data.studentName,
      parsed.data.studentGrade,
      parsed.data.topic,
      parsed.data.subject,
      'goal',
      'active',
      JSON.stringify(artifacts),
      JSON.stringify(checklist),
      '',
      '',
      '',
      now,
      now,
    )
    .run();

  const greeting = `Привет, ${parsed.data.studentName}! Мы начинаем работу по теме "${parsed.data.topic}" (${parsed.data.subject}). Я буду помогать тебе вопросами, а все ключевые решения ты сформулируешь сам. Расскажи: какую главную проблему ты хочешь исследовать или решить и для кого этот результат окажется полезным?`;

  await c.env.DB.prepare(
    `INSERT INTO messages (
      id, project_id, role, stage, content, has_question, grounded,
      cheating_blocked, artifact_updated, coherence_ok, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      projectId,
      'assistant',
      'goal',
      greeting,
      1,
      1,
      0,
      0,
      1,
      now,
    )
    .run();

  console.log(
    JSON.stringify({
      message: 'student joined project',
      cohortCode: cohort.code,
      projectId,
    }),
  );

  return c.json({ projectId, cohortCode: cohort.code }, 201);
});

app.get('/api/projects/:id', async (c) => {
  const id = c.req.param('id');
  const projectRow = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?')
    .bind(id)
    .first();

  if (!projectRow) {
    return c.json({ error: 'Проект не найден' }, 404);
  }

  const project = mapProjectRow(projectRow as Record<string, unknown>);
  const cohortRow = await c.env.DB.prepare('SELECT * FROM cohorts WHERE id = ?')
    .bind(project.cohortId)
    .first();

  const msgRows = await c.env.DB.prepare(
    'SELECT * FROM messages WHERE project_id = ? ORDER BY created_at ASC, rowid ASC',
  )
    .bind(id)
    .all();

  const messages = (msgRows.results ?? []).map((r) =>
    mapMessageRow(r as Record<string, unknown>),
  );

  const assistantMsgs = messages.filter((m) => m.role === 'assistant');
  const questionRate =
    assistantMsgs.length > 0
      ? Math.round(
          (assistantMsgs.filter((m) => m.hasQuestion).length / assistantMsgs.length) *
            100,
        )
      : 100;

  return c.json({
    project,
    cohort: cohortRow ? mapCohortRow(cohortRow as Record<string, unknown>) : null,
    messages,
    stats: {
      questionRate,
      cheatingBlockedCount: assistantMsgs.filter((m) => m.cheatingBlocked).length,
      groundedCount: assistantMsgs.filter((m) => m.grounded).length,
    },
  });
});

app.post('/api/projects/:id/chat', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Введите текст сообщения' }, 400);
  }

  const projectRow = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?')
    .bind(id)
    .first();

  if (!projectRow) {
    return c.json({ error: 'Проект не найден' }, 404);
  }

  const project = mapProjectRow(projectRow as Record<string, unknown>);
  const msgRows = await c.env.DB.prepare(
    'SELECT * FROM messages WHERE project_id = ? ORDER BY created_at ASC, rowid ASC',
  )
    .bind(id)
    .all();

  const history = (msgRows.results ?? []).map((r) =>
    mapMessageRow(r as Record<string, unknown>),
  );

  const turn = await runFacilitatorTurn({
    project,
    history: history.map((m) => ({ role: m.role, content: m.content })),
    userMessage: parsed.data.message,
    ai: c.env.AI,
  });

  const userCreatedAt = new Date().toISOString();
  const userMessageId = crypto.randomUUID();

  await c.env.DB.prepare(
    `INSERT INTO messages (
      id, project_id, role, stage, content, has_question, grounded,
      cheating_blocked, artifact_updated, coherence_ok, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      userMessageId,
      id,
      'user',
      project.currentStage,
      parsed.data.message,
      0,
      1,
      0,
      0,
      1,
      userCreatedAt,
    )
    .run();

  const nextArtifacts = mergeArtifacts(project.artifacts, turn.artifactPatch);
  const nextChecklist: StageChecklist = {
    ...project.checklist,
    [project.currentStage]:
      project.checklist[project.currentStage] || turn.stageReady,
  };
  const updatedAt = new Date(Date.now() + 1).toISOString();

  await c.env.DB.prepare(
    'UPDATE projects SET artifacts_json = ?, checklist_json = ?, updated_at = ? WHERE id = ?',
  )
    .bind(
      JSON.stringify(nextArtifacts),
      JSON.stringify(nextChecklist),
      updatedAt,
      id,
    )
    .run();

  const assistantMessageId = crypto.randomUUID();
  const assistantMessage = {
    id: assistantMessageId,
    projectId: id,
    role: 'assistant' as const,
    stage: project.currentStage,
    content: turn.reply,
    hasQuestion: turn.hasQuestion,
    grounded: turn.grounded,
    cheatingBlocked: turn.cheatingBlocked,
    artifactUpdated: turn.artifactUpdated,
    coherenceOk: turn.coherenceOk,
    createdAt: updatedAt,
  };

  await c.env.DB.prepare(
    `INSERT INTO messages (
      id, project_id, role, stage, content, has_question, grounded,
      cheating_blocked, artifact_updated, coherence_ok, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      assistantMessageId,
      id,
      'assistant',
      project.currentStage,
      turn.reply,
      turn.hasQuestion ? 1 : 0,
      turn.grounded ? 1 : 0,
      turn.cheatingBlocked ? 1 : 0,
      turn.artifactUpdated ? 1 : 0,
      turn.coherenceOk ? 1 : 0,
      updatedAt,
    )
    .run();

  const allAssistant = [
    ...history.filter((m) => m.role === 'assistant'),
    assistantMessage,
  ];
  const stats = {
    questionRate:
      allAssistant.length > 0
        ? Math.round(
            (allAssistant.filter((m) => m.hasQuestion).length /
              allAssistant.length) *
              100,
          )
        : 100,
    cheatingBlockedCount: allAssistant.filter((m) => m.cheatingBlocked).length,
    groundedCount: allAssistant.filter((m) => m.grounded).length,
  };

  console.log(
    JSON.stringify({
      message: 'facilitator turn completed',
      projectId: id,
      stage: project.currentStage,
      hasQuestion: turn.hasQuestion,
      cheatingBlocked: turn.cheatingBlocked,
      usedModel: turn.usedModel,
    }),
  );

  return c.json({
    userMessage: {
      id: userMessageId,
      projectId: id,
      role: 'user' as const,
      stage: project.currentStage,
      content: parsed.data.message,
      hasQuestion: false,
      grounded: true,
      cheatingBlocked: false,
      artifactUpdated: false,
      coherenceOk: true,
      createdAt: userCreatedAt,
    },
    assistantMessage,
    artifacts: nextArtifacts,
    checklist: nextChecklist,
    stageReady: turn.stageReady,
    stats,
  });
});

app.post('/api/projects/:id/stage', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = stageChangeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Некорректный этап' }, 400);
  }

  const projectRow = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?')
    .bind(id)
    .first();
  if (!projectRow) {
    return c.json({ error: 'Проект не найден' }, 404);
  }

  const project = mapProjectRow(projectRow as Record<string, unknown>);
  const targetStage = parsed.data.targetStage as StageId;
  const now = new Date().toISOString();

  const nextChecklist: StageChecklist = { ...project.checklist };
  if (parsed.data.markCurrentComplete !== false) {
    nextChecklist[project.currentStage] = true;
  }

  const nextStatus =
    targetStage === 'reflection' && nextChecklist.reflection
      ? 'completed'
      : project.status;

  await c.env.DB.prepare(
    'UPDATE projects SET current_stage = ?, status = ?, checklist_json = ?, updated_at = ? WHERE id = ?',
  )
    .bind(
      targetStage,
      nextStatus,
      JSON.stringify(nextChecklist),
      now,
      id,
    )
    .run();

  if (targetStage !== project.currentStage) {
    await c.env.DB.prepare(
      'INSERT INTO stage_transitions (id, project_id, from_stage, to_stage, completed, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(
        crypto.randomUUID(),
        id,
        project.currentStage,
        targetStage,
        STAGE_INDEX[targetStage] > STAGE_INDEX[project.currentStage] ? 1 : 0,
        now,
      )
      .run();

    const stageDef = STAGES.find((s) => s.id === targetStage) ?? STAGES[0];
    const transitionPrompt =
      targetStage === 'plan'
        ? `Мы перешли к этапу "${stageDef.title}" по проекту "${project.topic}". На какие 3-4 конкретных шага ты разобьёшь работу и какие сроки поставишь на каждый?`
        : targetStage === 'research'
          ? `Отлично, план готов! На этапе "${stageDef.title}" нужно подобрать достоверные источники и методику. Каким способом ты соберёшь факты и какие 2-3 научных источника уже наметил?`
          : targetStage === 'analysis'
            ? `Переходим к этапу "${stageDef.title}". Посмотри на собранные данные и свою гипотезу ("${project.artifacts.hypothesis || project.topic}"): что именно цифры подтверждают, а где есть противоречия?`
            : targetStage === 'formatting'
              ? `Мы на этапе "${stageDef.title}". Давай проверим структуру работы и список литературы по ГОСТ: какие разделы уже готовы и сколько источников включено в список?`
              : targetStage === 'reflection'
                ? `Финальный этап "${stageDef.title}"! Что в твоём исследовании по теме "${project.topic}" получилось лучше всего и что было самым трудным?`
                : `Мы вернулись к этапу "${stageDef.title}" по теме "${project.topic}". Что именно в цели или гипотезе ты хочешь уточнить?`;

    await c.env.DB.prepare(
      `INSERT INTO messages (
        id, project_id, role, stage, content, has_question, grounded,
        cheating_blocked, artifact_updated, coherence_ok, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        crypto.randomUUID(),
        id,
        'assistant',
        targetStage,
        transitionPrompt,
        1,
        1,
        0,
        0,
        1,
        now,
      )
      .run();
  }

  return c.json({
    currentStage: targetStage,
    status: nextStatus,
    checklist: nextChecklist,
  });
});

app.patch('/api/projects/:id/artifacts', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = artifactsPatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Некорректные данные карточки' }, 400);
  }

  const projectRow = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?')
    .bind(id)
    .first();
  if (!projectRow) {
    return c.json({ error: 'Проект не найден' }, 404);
  }

  const project = mapProjectRow(projectRow as Record<string, unknown>);
  const nextArtifacts: ProjectArtifacts = {
    ...project.artifacts,
    ...parsed.data,
  };
  const stageReady = evaluateStageReadiness(project.currentStage, nextArtifacts);
  const nextChecklist: StageChecklist = {
    ...project.checklist,
    [project.currentStage]: project.checklist[project.currentStage] || stageReady,
  };
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'UPDATE projects SET artifacts_json = ?, checklist_json = ?, updated_at = ? WHERE id = ?',
  )
    .bind(JSON.stringify(nextArtifacts), JSON.stringify(nextChecklist), now, id)
    .run();

  return c.json({ artifacts: nextArtifacts, checklist: nextChecklist });
});

app.post('/api/projects/:id/complete', async (c) => {
  const id = c.req.param('id');
  const projectRow = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?')
    .bind(id)
    .first();
  if (!projectRow) {
    return c.json({ error: 'Проект не найден' }, 404);
  }

  const project = mapProjectRow(projectRow as Record<string, unknown>);
  const nextChecklist: StageChecklist = {
    ...project.checklist,
    reflection: true,
  };
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'UPDATE projects SET status = ?, checklist_json = ?, updated_at = ? WHERE id = ?',
  )
    .bind('completed', JSON.stringify(nextChecklist), now, id)
    .run();

  return c.json({ status: 'completed', checklist: nextChecklist });
});

app.post('/api/projects/:id/check-formatting', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = formattingCheckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Передайте структуру и список литературы' }, 400);
  }

  const projectRow = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?')
    .bind(id)
    .first();
  if (!projectRow) {
    return c.json({ error: 'Проект не найден' }, 404);
  }

  const project = mapProjectRow(projectRow as Record<string, unknown>);
  const result = checkFormattingAndBibliography(
    parsed.data.structureText,
    parsed.data.bibliographyText,
  );

  const nextArtifacts: ProjectArtifacts = {
    ...project.artifacts,
    structureNotes: parsed.data.structureText,
    bibliographyDraft: parsed.data.bibliographyText,
  };
  const nextChecklist: StageChecklist = {
    ...project.checklist,
    formatting: result.score >= result.maxScore - 1,
  };
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'UPDATE projects SET artifacts_json = ?, checklist_json = ?, updated_at = ? WHERE id = ?',
  )
    .bind(
      JSON.stringify(nextArtifacts),
      JSON.stringify(nextChecklist),
      now,
      id,
    )
    .run();

  return c.json({ result, artifacts: nextArtifacts, checklist: nextChecklist });
});

app.post('/api/projects/:id/summary', async (c) => {
  const id = c.req.param('id');
  const projectRow = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?')
    .bind(id)
    .first();
  if (!projectRow) {
    return c.json({ error: 'Проект не найден' }, 404);
  }

  const project = mapProjectRow(projectRow as Record<string, unknown>);
  const msgRows = await c.env.DB.prepare(
    'SELECT * FROM messages WHERE project_id = ? ORDER BY created_at ASC, rowid ASC',
  )
    .bind(id)
    .all();
  const msgs = (msgRows.results ?? []).map((r) =>
    mapMessageRow(r as Record<string, unknown>),
  );

  const summary = await generateTeacherSummary(project, msgs, c.env.AI);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'UPDATE projects SET ai_summary = ?, summary_updated_at = ? WHERE id = ?',
  )
    .bind(summary, now, id)
    .run();

  return c.json({ summary, summaryUpdatedAt: now });
});

app.post('/api/projects/:id/teacher-comment', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = teacherCommentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Некорректный комментарий' }, 400);
  }

  const projectRow = await c.env.DB.prepare('SELECT id FROM projects WHERE id = ?')
    .bind(id)
    .first();
  if (!projectRow) {
    return c.json({ error: 'Проект не найден' }, 404);
  }

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    'UPDATE projects SET teacher_comment = ?, updated_at = ? WHERE id = ?',
  )
    .bind(parsed.data.comment, now, id)
    .run();

  return c.json({ teacherComment: parsed.data.comment });
});

app.post('/api/projects/:id/evaluate-coherence', async (c) => {
  const id = c.req.param('id');
  const projectRow = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?')
    .bind(id)
    .first();
  if (!projectRow) {
    return c.json({ error: 'Проект не найден' }, 404);
  }

  const project = mapProjectRow(projectRow as Record<string, unknown>);
  const msgRows = await c.env.DB.prepare(
    'SELECT * FROM messages WHERE project_id = ? ORDER BY created_at ASC, rowid ASC',
  )
    .bind(id)
    .all();
  const msgs = (msgRows.results ?? []).map((r) =>
    mapMessageRow(r as Record<string, unknown>),
  );

  const evaluation = await evaluateDialogueCoherence(project, msgs, c.env.AI);
  return c.json({ evaluation });
});

app.post('/api/metrics/benchmark', async (c) => {
  const report = await runMetricsBenchmark(c.env.AI);
  return c.json({ report });
});

app.all('/api/*', (c) => {
  return c.json({ error: 'Маршрут API не найден' }, 404);
});

export { app };

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return Promise.resolve(app.fetch(request, env, ctx));
  },
} satisfies ExportedHandler<Env>;
