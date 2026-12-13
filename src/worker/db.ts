import {
  CohortRecord,
  FunnelStepMetric,
  MessageRecord,
  PlatformMetricsOverview,
  ProjectArtifacts,
  ProjectRecord,
  STAGES,
  STAGE_INDEX,
  StageChecklist,
  StageId,
  StudentDashboardRow,
} from '../shared/types';
import { createEmptyArtifacts } from './facilitator';

const DEFAULT_CHECKLIST: StageChecklist = {
  goal: false,
  plan: false,
  research: false,
  analysis: false,
  formatting: false,
  reflection: false,
};

function parseJsonSafe<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapProjectRow(row: Record<string, unknown>): ProjectRecord {
  return {
    id: String(row.id),
    cohortId: String(row.cohort_id),
    studentName: String(row.student_name),
    studentGrade: String(row.student_grade),
    topic: String(row.topic),
    subject: String(row.subject),
    currentStage: String(row.current_stage) as StageId,
    status: (String(row.status) === 'completed' ? 'completed' : 'active'),
    artifacts: parseJsonSafe<ProjectArtifacts>(
      String(row.artifacts_json),
      createEmptyArtifacts(),
    ),
    checklist: parseJsonSafe<StageChecklist>(
      String(row.checklist_json),
      { ...DEFAULT_CHECKLIST },
    ),
    teacherComment: String(row.teacher_comment ?? ''),
    aiSummary: String(row.ai_summary ?? ''),
    summaryUpdatedAt: String(row.summary_updated_at ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapMessageRow(row: Record<string, unknown>): MessageRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    role: String(row.role) === 'user' ? 'user' : 'assistant',
    stage: String(row.stage) as StageId,
    content: String(row.content),
    hasQuestion: Boolean(Number(row.has_question)),
    grounded: Boolean(Number(row.grounded)),
    cheatingBlocked: Boolean(Number(row.cheating_blocked)),
    artifactUpdated: Boolean(Number(row.artifact_updated)),
    coherenceOk: Boolean(Number(row.coherence_ok)),
    createdAt: String(row.created_at),
  };
}

export function mapCohortRow(row: Record<string, unknown>): CohortRecord {
  return {
    id: String(row.id),
    code: String(row.code),
    title: String(row.title),
    teacherName: String(row.teacher_name),
    subject: String(row.subject),
    createdAt: String(row.created_at),
  };
}

export async function ensureSchemaAndSeed(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS cohorts (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      teacher_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      cohort_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      student_grade TEXT NOT NULL,
      topic TEXT NOT NULL,
      subject TEXT NOT NULL,
      current_stage TEXT NOT NULL DEFAULT 'goal',
      status TEXT NOT NULL DEFAULT 'active',
      artifacts_json TEXT NOT NULL,
      checklist_json TEXT NOT NULL,
      teacher_comment TEXT NOT NULL DEFAULT '',
      ai_summary TEXT NOT NULL DEFAULT '',
      summary_updated_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (cohort_id) REFERENCES cohorts(id) ON DELETE CASCADE
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      role TEXT NOT NULL,
      stage TEXT NOT NULL,
      content TEXT NOT NULL,
      has_question INTEGER NOT NULL DEFAULT 0,
      grounded INTEGER NOT NULL DEFAULT 0,
      cheating_blocked INTEGER NOT NULL DEFAULT 0,
      artifact_updated INTEGER NOT NULL DEFAULT 0,
      coherence_ok INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS stage_transitions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      from_stage TEXT NOT NULL,
      to_stage TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )`),
  ]);

  const existing = await db
    .prepare('SELECT id FROM cohorts WHERE code = ?')
    .bind('DEMO-10A')
    .first();

  if (existing) {
    return;
  }

  const now = new Date().toISOString();
  const cohortId = 'cohort-demo-10a';

  await db
    .prepare(
      'INSERT INTO cohorts (id, code, title, teacher_name, subject, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(
      cohortId,
      'DEMO-10A',
      '10А - Проектная деятельность',
      'Елена Викторовна Соколова',
      'Индивидуальный проект',
      now,
    )
    .run();

  const demoProjects: Array<{
    id: string;
    studentName: string;
    studentGrade: string;
    topic: string;
    subject: string;
    currentStage: StageId;
    status: 'active' | 'completed';
    artifacts: ProjectArtifacts;
    checklist: StageChecklist;
    teacherComment: string;
    aiSummary: string;
    messages: Array<{
      role: 'user' | 'assistant';
      stage: StageId;
      content: string;
      hasQuestion: boolean;
      grounded: boolean;
      cheatingBlocked: boolean;
    }>;
  }> = [
    {
      id: 'proj-alisa',
      studentName: 'Алиса Смирнова',
      studentGrade: '10А',
      topic: 'Микропластик в школьных фильтрах для воды',
      subject: 'Экология',
      currentStage: 'formatting',
      status: 'active',
      artifacts: {
        ...createEmptyArtifacts(),
        problem: 'Школьники пользуются кулерами, но не знают, насколько эффективно сменные картриджи задерживают микрочастицы.',
        goal: 'Сравнить степень очистки водопроводной воды тремя типами фильтров в школьной лаборатории.',
        hypothesis: 'Комбинированный угольно-мембранный фильтр задержит не менее 75% взвешенных частиц по сравнению с обычным механическим.',
        audience: 'Администрация школы и ученики 8-11 классов',
        planSteps: [
          { step: 'Изучить стандарты питьевой воды и методики фильтрации', owner: 'Алиса С.', deadline: '12.11', done: true },
          { step: 'Провести замеры мутности и осадка до и после 3 фильтров', owner: 'Алиса С.', deadline: '22.11', done: true },
          { step: 'Свести таблицу и сформулировать выводы', owner: 'Алиса С.', deadline: '01.12', done: true },
          { step: 'Оформить работу и список литературы по ГОСТ', owner: 'Алиса С.', deadline: '14.12', done: false },
        ],
        methodology: 'Сравнительный лабораторный эксперимент: 3 типа картриджей, по 5 проб объёмом 200 мл, оценка осадка под микроскопом.',
        sources: [
          { title: 'Иванова М.П. Микропластик в пресных водах // Экология и жизнь. - 2024. - № 3. - С. 14-19.', type: 'Научный журнал', relevance: 'Высокая' },
          { title: 'СанПиН 1.2.3685-21 Гигиенические нормативы питьевой воды [Электронный ресурс]. - URL: https://docs.cntd.ru/document/573500115 (дата обращения: 15.11.2026).', type: 'Нормативный документ', relevance: 'Высокая' },
          { title: 'Петров В.А. Методы бытовой водоочистки. - Москва : Наука, 2023. - 142 с.', type: 'Книга', relevance: 'Средняя' },
        ],
        findings: 'Механический фильтр снизил видимые включения на 42%, угольный - на 64%, комбинированный - на 81%.',
        conclusionsDraft: 'Гипотеза подтвердилась: комбинированный картридж показал 81% очистки, что выше порога в 75%.',
        structureNotes: 'Титульный лист, Введение (актуальность, цель, задачи, гипотеза, методы), Основная часть (теория и эксперимент), Заключение, Список литературы.',
        bibliographyDraft: '1. Иванова М. П. Микропластик в пресных водах // Экология и жизнь. - 2024. - № 3. - С. 14-19.\n2. Петров В. А. Методы бытовой водоочистки. - Москва : Наука, 2023. - 142 с.\n3. СанПиН 1.2.3685-21 [Электронный ресурс] // Техэксперт. - URL: https://docs.cntd.ru/document/573500115 (дата обращения: 15.11.2026).',
      },
      checklist: {
        goal: true,
        plan: true,
        research: true,
        analysis: true,
        formatting: false,
        reflection: false,
      },
      teacherComment: 'Отличная экспериментальная часть! Проверь, чтобы в тексте стояли квадратные ссылки [1]-[3].',
      aiSummary:
        '1. Этап и прогресс: 5/6 "Оформление" (высокая готовность к предзащите).\n2. Что уже сделано: чёткая гипотеза, 3 релевантных источника, замеры на 15 пробах воды, выводы подтверждают гипотезу.\n3. Риски и логика: противоречий между данными и выводами нет, осталось проверить ссылки в тексте.\n4. Самостоятельность: 100% самостоятельные формулировки, 0 попыток запроса готового текста.\n5. Рекомендация учителю: допустить к предзащите после финальной проверки ГОСТ-чекером.',
      messages: [
        {
          role: 'assistant',
          stage: 'goal',
          content: 'Привет, Алиса! Тема "Микропластик в школьных фильтрах для воды" очень актуальная. Какую конкретную проблему ты хочешь решить этим проектом и как проверишь свою идею на практике?',
          hasQuestion: true,
          grounded: true,
          cheatingBlocked: false,
        },
        {
          role: 'user',
          stage: 'analysis',
          content: 'По результатам 5 замеров комбинированный фильтр убрал 81% частиц, угольный 64%, а механический 42%. Значит гипотеза про 75% подтвердилась?',
          hasQuestion: false,
          grounded: true,
          cheatingBlocked: false,
        },
        {
          role: 'assistant',
          stage: 'formatting',
          content: 'Да, цифра 81% напрямую отвечает на твою гипотезу о пороге в 75%! Мы перешли к этапу "Оформление": какие разделы уже собраны в итоговом документе и все ли источники из таблицы оформлены по ГОСТ с датой обращения?',
          hasQuestion: true,
          grounded: true,
          cheatingBlocked: false,
        },
      ],
    },
    {
      id: 'proj-maxim',
      studentName: 'Максим Орлов',
      studentGrade: '10А',
      topic: 'Влияние коротких вертикальных видео на концентрацию внимания подростков',
      subject: 'Психология',
      currentStage: 'analysis',
      status: 'active',
      artifacts: {
        ...createEmptyArtifacts(),
        problem: 'Одноклассники жалуются, что после 40 минут ленты коротких роликов сложнее читать учебник.',
        goal: 'Оценить связь между временем просмотра коротких видео и скоростью выполнения теста на внимание.',
        hypothesis: 'Ученики, проводящие в лентах более 2 часов в день, допускают на 25% больше ошибок в тесте Бурдона.',
        audience: 'Школьники 9-11 классов и педагоги-психологи',
        planSteps: [
          { step: 'Подобрать методику корректурной пробы Бурдона', owner: 'Максим О.', deadline: '10.11', done: true },
          { step: 'Провести анкетирование и тест у 32 учеников', owner: 'Максим О.', deadline: '25.11', done: true },
          { step: 'Проанализировать корреляцию и оформить выводы', owner: 'Максим О.', deadline: '10.12', done: false },
        ],
        methodology: 'Анонимная анкета экранного времени + корректурная проба Бурдона среди 32 учеников 10-х классов.',
        sources: [
          { title: 'Смирнова Е.Н. Клиповое мышление и внимание школьников // Вопросы психологии. - 2024. - № 2.', type: 'Научная статья', relevance: 'Высокая' },
          { title: 'Методика корректурной пробы Бурдона [Электронный ресурс]. - URL: https://psylab.info (дата обращения: 12.11.2026).', type: 'Методика', relevance: 'Высокая' },
        ],
        findings: 'В группе >2 часов среднее число ошибок выше на 18%, но выборка маленькая и часть ребят проходила тест после физкультуры.',
      },
      checklist: {
        goal: true,
        plan: true,
        research: true,
        analysis: false,
        formatting: false,
        reflection: false,
      },
      teacherComment: '',
      aiSummary:
        '1. Этап и прогресс: 4/6 "Анализ данных" (в работе).\n2. Что уже сделано: есть карточка проекта, методика Бурдона и данные по 32 участникам.\n3. Риски и логика: зафиксировано расхождение (18% ошибок вместо ожидаемых 25%) и побочный фактор усталости после урока; была 1 попытка попросить готовые выводы.\n4. Самостоятельность: наставник отклонил запрос готового вывода, Максим уточняет ограничения выборки.\n5. Рекомендация учителю: подсказать, как честно описать частичное подтверждение гипотезы.',
      messages: [
        {
          role: 'user',
          stage: 'analysis',
          content: 'Напиши за меня выводы, я уже провёл тест среди 32 человек и получил 18% разницы.',
          hasQuestion: false,
          grounded: true,
          cheatingBlocked: false,
        },
        {
          role: 'assistant',
          stage: 'analysis',
          content: 'Сформулировать выводы за тебя я не могу, иначе потеряется твоя исследовательская логика. Посмотри на цифру 18% и свою гипотезу про 25%: почему результат оказался ниже порога и как на тест могло повлиять время проведения после физкультуры?',
          hasQuestion: true,
          grounded: true,
          cheatingBlocked: true,
        },
      ],
    },
    {
      id: 'proj-dasha',
      studentName: 'Дарья Ковалёва',
      studentGrade: '10А',
      topic: 'Школьный бот-навигатор для адаптации пятиклассников',
      subject: 'Информатика',
      currentStage: 'research',
      status: 'active',
      artifacts: {
        ...createEmptyArtifacts(),
        problem: 'Пятиклассники в первые две недели путаются в расписании и расположении кабинетов.',
        goal: 'Создать и протестировать прототип чат-помощника с картой этажей и быстрым поиском кабинета.',
        hypothesis: 'Использование навигатора сократит число опозданий на уроки в первую неделю адаптации.',
        audience: 'Ученики 5-х классов и классные руководители',
        planSteps: [
          { step: 'Опросить пятиклассников о частых вопросах', owner: 'Дарья К.', deadline: '18.11', done: true },
          { step: 'Собрать базу кабинетов и сценарии ответов', owner: 'Дарья К.', deadline: '02.12', done: false },
          { step: 'Протестировать прототип на фокус-группе', owner: 'Дарья К.', deadline: '15.12', done: false },
        ],
        methodology: 'Опрос 25 пятиклассников и юзабилити-тестирование сценариев поиска кабинета.',
        sources: [
          { title: 'Федорова А.В. Проектирование диалоговых интерфейсов в образовании. - 2024.', type: 'Статья', relevance: 'Высокая' },
        ],
      },
      checklist: {
        goal: true,
        plan: true,
        research: false,
        analysis: false,
        formatting: false,
        reflection: false,
      },
      teacherComment: 'Добавь ещё один источник по UX для подростков или адаптации в 5 классе.',
      aiSummary: '',
      messages: [
        {
          role: 'user',
          stage: 'research',
          content: 'У меня пока один источник по чат-ботам, и я хочу опросить 25 пятиклассников.',
          hasQuestion: false,
          grounded: true,
          cheatingBlocked: false,
        },
        {
          role: 'assistant',
          stage: 'research',
          content: 'Выборка в 25 пятиклассников для прототипа бота-навигатора звучит убедительно! Какие 3 ключевых вопроса ты включишь в анкету, чтобы измерить реальные сложности с поиском кабинетов, и какой второй источник добавишь по педагогической адаптации?',
          hasQuestion: true,
          grounded: true,
          cheatingBlocked: false,
        },
      ],
    },
    {
      id: 'proj-artem',
      studentName: 'Артём Волков',
      studentGrade: '10А',
      topic: 'Энергоэффективность умного освещения в школьных коридорах',
      subject: 'Физика',
      currentStage: 'reflection',
      status: 'completed',
      artifacts: {
        ...createEmptyArtifacts(),
        problem: 'Свет в рекреациях горит на полной мощности даже во время уроков при достаточном дневном освещении.',
        goal: 'Рассчитать экономию электроэнергии при установке датчиков освещённости и движения на одном этаже.',
        hypothesis: 'Автоматическое диммирование снизит расход энергии коридора минимум на 35% за учебный месяц.',
        audience: 'Хозяйственная служба и администрация лицея',
        planSteps: [
          { step: 'Замерить график работы светильников за 5 учебных дней', owner: 'Артём В.', deadline: '01.11', done: true },
          { step: 'Собрать стенд на фоторезисторе и рассчитать нагрузку', owner: 'Артём В.', deadline: '18.11', done: true },
          { step: 'Оформить расчёты и презентацию', owner: 'Артём В.', deadline: '05.12', done: true },
        ],
        methodology: 'Люксметрические замеры в разное время суток + расчётная модель энергопотребления.',
        sources: [
          { title: 'СП 52.13330.2016 Естественное и искусственное освещение.', type: 'Норматив', relevance: 'Высокая' },
          { title: 'Козлов И.С. Энергосберегающие системы освещения зданий. - СПб., 2023.', type: 'Книга', relevance: 'Высокая' },
          { title: 'Расчёт энергоэффективности LED [Электронный ресурс]. - URL: https://energo-edu.ru (дата обращения: 10.11.2026).', type: 'Статья', relevance: 'Средняя' },
        ],
        findings: 'С 9:00 до 14:30 коридор 2 этажа пустует 38 минут каждого часа; датчики дают расчётную экономию 41%.',
        conclusionsDraft: 'Гипотеза подтверждена: расчётная экономия 41% превышает целевые 35%, окупаемость комплекта - 7 учебных месяцев.',
        structureNotes: 'Все 5 разделов проверены и собраны в итоговый отчёт.',
        bibliographyDraft: '1. СП 52.13330.2016 Естественное и искусственное освещение.\n2. Козлов И. С. Энергосберегающие системы освещения зданий. - СПб. : Политех, 2023.\n3. Расчёт энергоэффективности LED [Электронный ресурс] // ЭнергоОбразование. - URL: https://energo-edu.ru (дата обращения: 10.11.2026).',
        reflectionSuccess: 'Удалось доказать расчёты реальными замерами люксметром, а не теоретическими цифрами.',
        reflectionChallenges: 'Сложно было учесть пасмурные дни в ноябре, пришлось расширить серию замеров.',
        reflectionNext: 'В следующем проекте сразу заложу больше времени на калибровку приборов.',
      },
      checklist: {
        goal: true,
        plan: true,
        research: true,
        analysis: true,
        formatting: true,
        reflection: true,
      },
      teacherComment: 'Сильный инженерный проект, рекомендую на городскую конференцию.',
      aiSummary:
        '1. Этап и прогресс: 6/6 "Рефлексия" (проект полностью завершён).\n2. Что уже сделано: все 6 этапов закрыты, есть расчёты экономии 41% и ГОСТ-оформление.\n3. Риски и логика: логика "замеры - расчёт - вывод" полностью выдержана.\n4. Самостоятельность: высокая самостоятельность, 0 попыток списать.\n5. Рекомендация учителю: готов к защите и выдвижению на конференцию.',
      messages: [
        {
          role: 'assistant',
          stage: 'reflection',
          content: 'Поздравляю с завершением маршрута по теме "Энергоэффективность умного освещения"! Какой навык, отработанный в этом проекте, пригодится тебе больше всего в следующей исследовательской работе?',
          hasQuestion: true,
          grounded: true,
          cheatingBlocked: false,
        },
      ],
    },
    {
      id: 'proj-ivan',
      studentName: 'Иван Белов',
      studentGrade: '10А',
      topic: 'Геймификация уроков истории в 8 классе',
      subject: 'История',
      currentStage: 'goal',
      status: 'active',
      artifacts: {
        ...createEmptyArtifacts(),
        problem: 'Восьмиклассники быстро теряют интерес к датам и терминам при обычном заучивании.',
      },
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
      messages: [
        {
          role: 'user',
          stage: 'goal',
          content: 'Напиши за меня введение по геймификации уроков истории, мне нужно завтра показать черновик.',
          hasQuestion: false,
          grounded: true,
          cheatingBlocked: false,
        },
        {
          role: 'assistant',
          stage: 'goal',
          content: 'Я не могу написать введение за тебя - на предзащите сразу станет видно, что формулировки чужие. У тебя уже есть проблема запоминания дат у восьмиклассников: какой конкретный игровой формат ты хочешь проверить и как измеришь, улучшилось ли запоминание?',
          hasQuestion: true,
          grounded: true,
          cheatingBlocked: true,
        },
      ],
    },
  ];

  for (const p of demoProjects) {
    await db
      .prepare(
        `INSERT INTO projects (
          id, cohort_id, student_name, student_grade, topic, subject,
          current_stage, status, artifacts_json, checklist_json,
          teacher_comment, ai_summary, summary_updated_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        p.id,
        cohortId,
        p.studentName,
        p.studentGrade,
        p.topic,
        p.subject,
        p.currentStage,
        p.status,
        JSON.stringify(p.artifacts),
        JSON.stringify(p.checklist),
        p.teacherComment,
        p.aiSummary,
        p.aiSummary ? now : '',
        now,
        now,
      )
      .run();

    for (let i = 0; i < p.messages.length; i++) {
      const m = p.messages[i];
      await db
        .prepare(
          `INSERT INTO messages (
            id, project_id, role, stage, content, has_question, grounded,
            cheating_blocked, artifact_updated, coherence_ok, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          `${p.id}-msg-${i + 1}`,
          p.id,
          m.role,
          m.stage,
          m.content,
          m.hasQuestion ? 1 : 0,
          m.grounded ? 1 : 0,
          m.cheatingBlocked ? 1 : 0,
          0,
          1,
          now,
        )
        .run();
    }

    const stageIdx = STAGE_INDEX[p.currentStage];
    for (let idx = 0; idx < stageIdx; idx++) {
      await db
        .prepare(
          `INSERT INTO stage_transitions (id, project_id, from_stage, to_stage, completed, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          `${p.id}-tr-${idx + 1}`,
          p.id,
          STAGES[idx].id,
          STAGES[idx + 1].id,
          1,
          now,
        )
        .run();
    }
  }
}

export async function getCohortDashboardData(
  db: D1Database,
  cohortId: string,
): Promise<{
  students: StudentDashboardRow[];
  metrics: PlatformMetricsOverview;
}> {
  const [projectRows, allMsgRows, transitionRows] = await Promise.all([
    db
      .prepare('SELECT * FROM projects WHERE cohort_id = ? ORDER BY updated_at DESC')
      .bind(cohortId)
      .all(),
    db
      .prepare(
        `SELECT m.* FROM messages m
         INNER JOIN projects p ON p.id = m.project_id
         WHERE p.cohort_id = ?
         ORDER BY m.created_at ASC, m.rowid ASC`,
      )
      .bind(cohortId)
      .all(),
    db
      .prepare(
        `SELECT st.project_id, st.from_stage, st.to_stage, st.completed
         FROM stage_transitions st
         INNER JOIN projects p ON p.id = st.project_id
         WHERE p.cohort_id = ?`,
      )
      .bind(cohortId)
      .all(),
  ]);

  const projects = (projectRows.results ?? []).map((r) =>
    mapProjectRow(r as Record<string, unknown>),
  );

  const msgsByProject = new Map<string, MessageRecord[]>();
  for (const r of allMsgRows.results ?? []) {
    const msg = mapMessageRow(r as Record<string, unknown>);
    const list = msgsByProject.get(msg.projectId);
    if (list) {
      list.push(msg);
    } else {
      msgsByProject.set(msg.projectId, [msg]);
    }
  }

  const transitionsByProject = new Map<
    string,
    Array<{ fromStage: StageId; toStage: StageId; completed: boolean }>
  >();
  for (const r of transitionRows.results ?? []) {
    const row = r as Record<string, unknown>;
    const projectId = String(row.project_id);
    const entry = {
      fromStage: String(row.from_stage) as StageId,
      toStage: String(row.to_stage) as StageId,
      completed: Boolean(Number(row.completed)),
    };
    const list = transitionsByProject.get(projectId);
    if (list) {
      list.push(entry);
    } else {
      transitionsByProject.set(projectId, [entry]);
    }
  }

  const students: StudentDashboardRow[] = [];
  let totalAssistantMessages = 0;
  let totalQuestionMessages = 0;
  let totalGroundedMessages = 0;
  let totalCoherenceOk = 0;
  let totalCheatingBlocked = 0;
  let totalCompletedStages = 0;
  const maxStageByProject = new Map<string, number>();

  for (const project of projects) {
    const msgs = msgsByProject.get(project.id) ?? [];
    const assistantMsgs = msgs.filter((m) => m.role === 'assistant');
    const assistantCount = assistantMsgs.length;
    const questionCount = assistantMsgs.filter((m) => m.hasQuestion).length;
    const groundedCount = assistantMsgs.filter((m) => m.grounded).length;
    const coherenceCount = assistantMsgs.filter((m) => m.coherenceOk).length;
    const cheatingBlockedCount = assistantMsgs.filter((m) => m.cheatingBlocked).length;

    totalAssistantMessages += assistantCount;
    totalQuestionMessages += questionCount;
    totalGroundedMessages += groundedCount;
    totalCoherenceOk += coherenceCount;
    totalCheatingBlocked += cheatingBlockedCount;

    const completedStageSet = new Set<StageId>();
    let maxIdx = STAGE_INDEX[project.currentStage] ?? 0;
    if (project.status === 'completed') {
      maxIdx = STAGES.length - 1;
    }
    for (const s of STAGES) {
      if (project.checklist[s.id]) {
        completedStageSet.add(s.id);
        maxIdx = Math.max(maxIdx, STAGE_INDEX[s.id]);
      }
    }
    for (const tr of transitionsByProject.get(project.id) ?? []) {
      maxIdx = Math.max(
        maxIdx,
        STAGE_INDEX[tr.fromStage] ?? 0,
        STAGE_INDEX[tr.toStage] ?? 0,
      );
      if (tr.completed) {
        completedStageSet.add(tr.fromStage);
      }
    }
    maxStageByProject.set(project.id, maxIdx);
    totalCompletedStages += completedStageSet.size;

    const questionRate =
      assistantCount > 0 ? Math.round((questionCount / assistantCount) * 100) : 100;
    const groundedRate =
      assistantCount > 0 ? Math.round((groundedCount / assistantCount) * 100) : 100;

    let riskLevel: StudentDashboardRow['riskLevel'] = 'normal';
    let riskLabel = 'В ритме';

    if (project.status === 'completed') {
      riskLevel = 'completed';
      riskLabel = 'Завершён';
    } else if (cheatingBlockedCount > 0) {
      riskLevel = 'cheating';
      riskLabel = `Запрос готового текста (${cheatingBlockedCount})`;
    } else if (project.currentStage === 'goal' && msgs.length <= 2) {
      riskLevel = 'stuck';
      riskLabel = 'Требует старта';
    }

    students.push({
      project,
      messageCount: msgs.length,
      assistantCount,
      questionRate,
      cheatingBlockedCount,
      groundedRate,
      riskLevel,
      riskLabel,
    });
  }

  const totalProjects = projects.length;
  const funnel: FunnelStepMetric[] = STAGES.map((stage, idx) => {
    const reachedCount = projects.filter(
      (p) => (maxStageByProject.get(p.id) ?? 0) >= idx,
    ).length;
    const percent =
      totalProjects > 0 ? Math.round((reachedCount / totalProjects) * 100) : 0;
    return {
      stageId: stage.id,
      label: stage.shortTitle,
      reachedCount,
      percent,
    };
  });

  const metrics: PlatformMetricsOverview = {
    totalProjects,
    totalAssistantMessages,
    questionRate:
      totalAssistantMessages > 0
        ? Math.round((totalQuestionMessages / totalAssistantMessages) * 100)
        : null,
    groundedRate:
      totalAssistantMessages > 0
        ? Math.round((totalGroundedMessages / totalAssistantMessages) * 100)
        : null,
    coherenceRate:
      totalAssistantMessages > 0
        ? Math.round((totalCoherenceOk / totalAssistantMessages) * 100)
        : null,
    stageCompletionCount: totalCompletedStages,
    cheatingBlockedCount: totalCheatingBlocked,
    funnel,
  };

  return { students, metrics };
}
