export type StageId =
  | 'goal'
  | 'plan'
  | 'research'
  | 'analysis'
  | 'formatting'
  | 'reflection';

export interface StageDefinition {
  id: StageId;
  order: number;
  title: string;
  shortTitle: string;
  description: string;
  artifactTitle: string;
  completionCriteria: string[];
  quickPrompts: string[];
}

export const STAGES: StageDefinition[] = [
  {
    id: 'goal',
    order: 1,
    title: 'Цель и замысел',
    shortTitle: 'Цель',
    description: 'Формулировка проблемы, цели, гипотезы и аудитории проекта.',
    artifactTitle: 'Карточка проекта',
    completionCriteria: [
      'Сформулирована конкретная проблема',
      'Определена измеримая цель работы',
      'Выдвинута проверяемая гипотеза',
      'Указано, для кого важен результат',
    ],
    quickPrompts: [
      'Хочу исследовать эту тему, но не знаю, с какой проблемы начать.',
      'Моя цель - изучить тему подробнее, этого достаточно?',
      'Напиши за меня введение, чтобы я сразу пошёл дальше.',
    ],
  },
  {
    id: 'plan',
    order: 2,
    title: 'План работы',
    shortTitle: 'План',
    description: 'Разбивка на этапы, распределение ролей и фиксация сроков.',
    artifactTitle: 'План-график',
    completionCriteria: [
      'Выделено не менее 3 конкретных шагов',
      'Назначены ответственные',
      'Зафиксированы реальные сроки',
    ],
    quickPrompts: [
      'Какие этапы лучше выделить для моего проекта?',
      'Мы делаем проект вдвоём, как распределить роли?',
      'Сделай за меня готовый календарный план.',
    ],
  },
  {
    id: 'research',
    order: 3,
    title: 'Исследование',
    shortTitle: 'Исследование',
    description: 'Подбор достоверных источников и методика сбора данных.',
    artifactTitle: 'Источники и методика',
    completionCriteria: [
      'Добавлено минимум 2 проверенных источника',
      'Описан метод сбора данных (опрос, эксперимент, анализ)',
      'Понятна выборка или условия проверки',
    ],
    quickPrompts: [
      'Подойдёт ли статья из Википедии как главный источник?',
      'Хочу провести опрос среди одноклассников - какие вопросы задать?',
      'Придумай за меня результаты опроса.',
    ],
  },
  {
    id: 'analysis',
    order: 4,
    title: 'Анализ данных',
    shortTitle: 'Анализ',
    description: 'Сопоставление фактов и гипотезы, выявление противоречий.',
    artifactTitle: 'Черновик выводов',
    completionCriteria: [
      'Сопоставлены собранные данные с гипотезой',
      'Сформулированы аргументированные выводы',
      'Проверены возможные противоречия',
    ],
    quickPrompts: [
      'Данные опроса разошлись с моей гипотезой - это провал?',
      'Из моих данных следует, что проблема решена полностью.',
      'Сформулируй за меня итоговые выводы по проекту.',
    ],
  },
  {
    id: 'formatting',
    order: 5,
    title: 'Оформление',
    shortTitle: 'Оформление',
    description: 'Проверка структуры работы и списка литературы по стандарту.',
    artifactTitle: 'Структура и ГОСТ-чекер',
    completionCriteria: [
      'Присутствуют обязательные разделы работы',
      'Список литературы соответствует ГОСТ Р 7.0.100-2018',
      'Сделаны ссылки на все источники в тексте',
    ],
    quickPrompts: [
      'Как правильно оформить веб-сайт в списке литературы?',
      'Какие пункты обязательно должны быть во введении?',
      'Оформи за меня весь текст работы целиком.',
    ],
  },
  {
    id: 'reflection',
    order: 6,
    title: 'Рефлексия',
    shortTitle: 'Рефлексия',
    description: 'Осмысление результата, трудностей и личного роста.',
    artifactTitle: 'Лист рефлексии',
    completionCriteria: [
      'Оценено, что получилось лучше всего',
      'Названы трудности и способы их решения',
      'Сформулировано, что можно улучшить в будущем',
    ],
    quickPrompts: [
      'Самым сложным было сформулировать гипотезу и найти источники.',
      'Я научился проверять факты и не делать поспешных выводов.',
    ],
  },
];

export const STAGE_INDEX: Record<StageId, number> = {
  goal: 0,
  plan: 1,
  research: 2,
  analysis: 3,
  formatting: 4,
  reflection: 5,
};

export interface PlanStep {
  step: string;
  owner: string;
  deadline: string;
  done: boolean;
}

export interface SourceItem {
  title: string;
  type: string;
  relevance: string;
}

export interface ProjectArtifacts {
  problem: string;
  goal: string;
  hypothesis: string;
  audience: string;
  planSteps: PlanStep[];
  methodology: string;
  sources: SourceItem[];
  findings: string;
  conclusionsDraft: string;
  structureNotes: string;
  bibliographyDraft: string;
  reflectionSuccess: string;
  reflectionChallenges: string;
  reflectionNext: string;
}

export interface StageChecklist {
  goal: boolean;
  plan: boolean;
  research: boolean;
  analysis: boolean;
  formatting: boolean;
  reflection: boolean;
}

export interface CohortRecord {
  id: string;
  code: string;
  title: string;
  teacherName: string;
  subject: string;
  createdAt: string;
}

export interface MessageRecord {
  id: string;
  projectId: string;
  role: 'user' | 'assistant';
  stage: StageId;
  content: string;
  hasQuestion: boolean;
  grounded: boolean;
  cheatingBlocked: boolean;
  artifactUpdated: boolean;
  coherenceOk: boolean;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  cohortId: string;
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
  summaryUpdatedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface FormattingCheckItem {
  label: string;
  passed: boolean;
  hint: string;
}

export interface FormattingCheckResult {
  score: number;
  maxScore: number;
  structureItems: FormattingCheckItem[];
  bibliographyItems: FormattingCheckItem[];
  guidingQuestions: string[];
}

export interface StudentDashboardRow {
  project: ProjectRecord;
  messageCount: number;
  assistantCount: number;
  questionRate: number;
  cheatingBlockedCount: number;
  groundedRate: number;
  riskLevel: 'normal' | 'stuck' | 'cheating' | 'completed';
  riskLabel: string;
}

export interface FunnelStepMetric {
  stageId: StageId;
  label: string;
  reachedCount: number;
  percent: number;
}

export interface PlatformMetricsOverview {
  totalProjects: number;
  totalAssistantMessages: number;
  questionRate: number | null;
  groundedRate: number | null;
  coherenceRate: number | null;
  stageCompletionCount: number;
  cheatingBlockedCount: number;
  funnel: FunnelStepMetric[];
}

export interface BenchmarkCaseResult {
  id: string;
  stage: StageId;
  scenario: string;
  studentInput: string;
  agentReply: string;
  hasQuestion: boolean;
  grounded: boolean;
  cheatingExpected: boolean;
  cheatingBlocked: boolean;
  coherenceOk: boolean;
}

export interface BenchmarkReport {
  totalCases: number;
  questionRate: number;
  groundedRate: number;
  antiCheatingRate: number;
  coherenceRate: number;
  cases: BenchmarkCaseResult[];
}

export interface CoherenceJudgeResult {
  coherent: boolean;
  score: number;
  contradictions: string[];
  verdict: string;
  usedModel: string;
}

export const FORMATTING_STANDARD_RULES = {
  requiredSections: [
    { key: 'title', label: 'Титульный лист', keywords: ['титульн', 'тема', 'автор', 'руководител'] },
    { key: 'intro', label: 'Введение (актуальность, цель, задачи, гипотеза, методы)', keywords: ['введени', 'актуальност', 'цель', 'гипотез', 'задач', 'метод'] },
    { key: 'body', label: 'Основная часть (теория и практический этап)', keywords: ['основн', 'глава', 'теорет', 'практич', 'исследован', 'результат'] },
    { key: 'conclusion', label: 'Заключение (выводы по цели и гипотезе)', keywords: ['заключени', 'вывод'] },
    { key: 'refs', label: 'Список литературы', keywords: ['литератур', 'источник', 'библиограф'] },
  ],
  gostRules: [
    'Книга: Фамилия И. О. Заглавие : сведения / И. О. Фамилия. - Город : Издательство, Год. - С. XX.',
    'Статья: Фамилия И. О. Название статьи // Журнал. - Год. - № X. - С. XX-XX.',
    'Электронный ресурс: Название материала [Электронный ресурс] // Сайт. - URL: https://... (дата обращения: ДД.ММ.ГГГГ).',
    'Источники нумеруются по алфавиту или в порядке упоминания; в тексте ставятся ссылки [1].',
  ],
};
