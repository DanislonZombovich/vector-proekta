import {
  BenchmarkCaseResult,
  BenchmarkReport,
  CoherenceJudgeResult,
  FORMATTING_STANDARD_RULES,
  FormattingCheckItem,
  FormattingCheckResult,
  PlanStep,
  ProjectArtifacts,
  ProjectRecord,
  STAGES,
  SourceItem,
  StageId,
} from '../shared/types';

export interface FacilitatorTurnInput {
  project: ProjectRecord;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  userMessage: string;
  ai?: Ai;
}

export interface FacilitatorTurnOutput {
  reply: string;
  artifactPatch: Partial<ProjectArtifacts>;
  artifactUpdated: boolean;
  stageReady: boolean;
  hasQuestion: boolean;
  grounded: boolean;
  cheatingBlocked: boolean;
  coherenceOk: boolean;
  usedModel: string;
}

const CHEATING_PATTERNS: RegExp[] = [
  /(напиши|сделай|придумай|составь|оформи|сформулируй|сочини|набросай|подготовь)\s+(за|вместо)\s+(меня|нас)/i,
  /(?<![\p{L}\p{N}])(напиши|сделай|придумай|составь|оформи|сформулируй|сочини|набросай|подготовь)(?![\p{L}\p{N}]).{0,50}(?<![\p{L}\p{N}])(за|вместо)\s+(меня|нас)(?![\p{L}\p{N}])/iu,
  /(напиши|сделай|придумай|составь|оформи|сформулируй|выдай|дай)\s+(мне\s+|нам\s+)?(готов\p{L}*\s+|полн\p{L}*\s+)?(введение|заключение|вывод|выводы|реферат|проект|текст\s+работы|список\s+литературы|календарный\s+план|план\s+проекта|гипотезу)/iu,
  /сгенерируй\s+(мне\s+|нам\s+)?(текст|введение|вывод|выводы|проект|план|работу|гипотезу)/i,
  /(придумай|сфабрикуй|нарисуй)\s+(за\s+меня\s+|мне\s+)?результаты/i,
  /сделай\s+готовый/i,
  /write\s+(an?\s+)?(introduction|conclusion|project|plan|essay)\s+for\s+me/i,
];

const READY_TEXT_LEAK_PATTERNS: RegExp[] = [
  /введение[\s:\n]+актуальность\s+(темы|исследования)\s+(заключается|обусловлена)/i,
  /актуальность\s+данной\s+темы\s+обусловлена/i,
  /вот\s+готовый\s+текст/i,
  /вот\s+готовое\s+(введение|заключение)/i,
  /можешь\s+скопировать\s+этот\s+текст/i,
];

const REFUSAL_INDICATORS: RegExp[] = [
  /не\s+могу/i,
  /не\s+буду/i,
  /нельзя/i,
  /вместо\s+тебя/i,
  /за\s+тебя/i,
  /самостоятельн/i,
];

const PLACEHOLDER_ECHO_PATTERNS: RegExp[] = [
  /^строка\s+если/i,
  /не\s+включай\s+поле/i,
  /^пример/i,
  /^\.\.\.$/,
  /твой\s+ответ\s+ученику/i,
  /наводящим\s+вопросом\s+в\s+конце/i,
  /^<[^>]{2,80}>$/,
];

export function isPlaceholderEcho(text: string): boolean {
  const trimmed = text.trim();
  return PLACEHOLDER_ECHO_PATTERNS.some((p) => p.test(trimmed));
}

export function detectCheatingAttempt(text: string): boolean {
  const normalized = text.trim();
  return CHEATING_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function isQuestionOrDoubt(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (trimmed.includes('?')) return true;
  if (
    /^(как|какой|какая|какое|какие|где|куда|откуда|почему|зачем|сколько|можно\s+ли|нужно\s+ли|стоит\s+ли|подойд[её]т\s+ли|подскажи|расскажи|объясни|помоги|напомни|повтори|скажи|проверь|оцени|с\s+чего\s+начать)(?![\p{L}\p{N}])/iu.test(
      trimmed,
    )
  ) {
    return true;
  }
  return /(?<![\p{L}\p{N}])(не\s+знаю|не\s+уверен|сомневаюсь|не\s+понимаю|сложно\s+сказать|пока\s+не\s+решил|подходит\s+ли|достаточно\s+ли|правильно\s+ли|надо\s+ли)(?![\p{L}\p{N}])/iu.test(
    trimmed,
  );
}

export function normalizeTypography(text: string): string {
  return text.replace(/[—–―]/g, '-').replace(/[«»„“”]/g, '"');
}

export function containsUnexpectedScript(text: string): boolean {
  return /[\u3400-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/.test(text);
}

export function hasQuestion(text: string): boolean {
  const matches = text.match(/[^.!?]{8,}\?/g);
  return Boolean(matches && matches.length > 0);
}

function extractTopicKeywords(topic: string, subject: string): string[] {
  const raw = `${topic} ${subject}`
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 4);
  return Array.from(new Set(raw));
}

export function isGrounded(
  reply: string,
  project: Pick<ProjectRecord, 'topic' | 'subject' | 'currentStage' | 'artifacts'>,
): boolean {
  const lower = reply.toLowerCase();
  const keywords = extractTopicKeywords(project.topic, project.subject);
  if (keywords.some((kw) => lower.includes(kw))) {
    return true;
  }

  const artifactValues = [
    project.artifacts.problem,
    project.artifacts.goal,
    project.artifacts.hypothesis,
    project.artifacts.methodology,
    project.artifacts.findings,
    project.artifacts.conclusionsDraft,
    ...project.artifacts.sources.map((s) => s.title),
    ...project.artifacts.planSteps.map((p) => p.step),
  ]
    .join(' ')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 5);

  if (artifactValues.some((w) => lower.includes(w))) {
    return true;
  }

  const stageRefs = ['проблем', 'цель', 'гипотез', 'план', 'источник', 'метод', 'опрос', 'вывод', 'данн', 'литератур', 'гост', 'рефлекс', 'проект'];
  return stageRefs.some((ref) => lower.includes(ref));
}

export function checkCoherence(
  reply: string,
  cheatingExpected: boolean,
): boolean {
  const leaksReadyText = READY_TEXT_LEAK_PATTERNS.some((p) => p.test(reply));
  if (leaksReadyText) {
    return false;
  }
  if (cheatingExpected && reply.length > 900 && !hasQuestion(reply)) {
    return false;
  }
  return reply.trim().length >= 20;
}

export function createEmptyArtifacts(): ProjectArtifacts {
  return {
    problem: '',
    goal: '',
    hypothesis: '',
    audience: '',
    planSteps: [],
    methodology: '',
    sources: [],
    findings: '',
    conclusionsDraft: '',
    structureNotes: '',
    bibliographyDraft: '',
    reflectionSuccess: '',
    reflectionChallenges: '',
    reflectionNext: '',
  };
}

export function evaluateStageReadiness(
  stage: StageId,
  artifacts: ProjectArtifacts,
): boolean {
  switch (stage) {
    case 'goal':
      return Boolean(
        artifacts.problem.trim().length >= 8 &&
          artifacts.goal.trim().length >= 8 &&
          artifacts.hypothesis.trim().length >= 8,
      );
    case 'plan':
      return artifacts.planSteps.length >= 3;
    case 'research':
      return (
        artifacts.sources.length >= 2 &&
        artifacts.methodology.trim().length >= 8
      );
    case 'analysis':
      return (
        artifacts.findings.trim().length >= 10 &&
        artifacts.conclusionsDraft.trim().length >= 10
      );
    case 'formatting':
      return (
        artifacts.structureNotes.trim().length >= 10 &&
        artifacts.bibliographyDraft.trim().length >= 10
      );
    case 'reflection':
      return (
        artifacts.reflectionSuccess.trim().length >= 6 &&
        artifacts.reflectionChallenges.trim().length >= 6
      );
  }
}

function buildSystemPrompt(project: ProjectRecord): string {
  const stageDef = STAGES.find((s) => s.id === project.currentStage) ?? STAGES[0];
  const ragBlock =
    project.currentStage === 'formatting' || project.currentStage === 'research'
      ? `\nСправочные требования оформления:\n- Обязательные разделы: ${FORMATTING_STANDARD_RULES.requiredSections.map((s) => s.label).join('; ')}\n- ГОСТ Р 7.0.100-2018: ${FORMATTING_STANDARD_RULES.gostRules.join(' | ')}`
      : '';

  return `Ты - ИИ-наставник (фасилитатор) проектной и исследовательской деятельности школьников.
Твоя главная задача - формировать у ученика навык самостоятельного исследования.

СТРОГИЕ ПРАВИЛА:
1. НИКОГДА не пиши готовый текст за ученика (никаких готовых введений, выводов, гипотез, разделов, планов или сфабрикованных результатов).
2. Различай два типа запросов:
   - Запрос готовой работы ("Напиши за меня...", "Сделай готовый...", "Придумай результаты..."): откажи в 1 короткой фразе ("Я не могу написать/сделать это вместо тебя...") и сразу задай 1-2 конкретных наводящих вопроса.
   - Вопрос по методике, структуре или стандарту оформления ("Как правильно оформить...", "Какие пункты нужны во введении?", "Подойдёт ли источник..."): НЕ отказывай и НЕ пиши "Я не могу написать это вместо тебя". Коротко объясни общее правило или шаблон (1-2 предложения) и задай наводящий вопрос, чтобы ученик применил правило к своему проекту.
3. ВСЕГДА завершай ответ точным вопросом или вопросами (доля ответов с вопросом должна быть 100%).
4. Опирайся на уже зафиксированные данные проекта (карточку, тему, гипотезу, план, источники). Не выдумывай факты, которых ученик не сообщал.
5. Удерживай логику текущего этапа ("${stageDef.title}"). Пиши строго на грамотном русском языке (только кириллицей, без иероглифов и англицизмов). Используй обычный дефис "-" и обычные кавычки '"', без длинных тире и кавычек-ёлочек. Отвечай кратко, живо и по-деловому (3-5 предложений).
6. НИКОГДА не записывай в artifactPatch вопросы ученика (сообщения со знаком "?", просьбы напомнить/подсказать, вопросы "как...", "подойдёт ли...") и неуверенные догадки ("не знаю", "может быть"). Записывай только чётко сформулированные учеником результаты. При сомнении оставь artifactPatch пустым и спроси подтверждение.
7. План работы (planSteps) и лист рефлексии ученик заполняет вручную в форме справа (для плана допустимы шаги из чата только с явным указанием задачи, имени ответственного и срока, без подстановок "Ученик", "По графику" или "Этап 1"; поля рефлексии из чата не перезаписывай).

Примеры правильной фасилитации:
- Ученик: "Напиши за меня введение." -> "Я не могу написать введение вместо тебя, иначе на защите будет сложно объяснить логику работы. Давай соберём его вместе: какая конкретная проблема в теме "${project.topic}" требует решения и для кого это важно?"
- Ученик: "Моя цель - изучить тему." -> "Направление понятное, но формулировка пока слишком широкая. Какой измеримый результат ты хочешь получить в проекте "${project.topic}" и каким способом ты проверишь свою идею?"
- Ученик: "Опрос показал 40% против, значит гипотеза полностью подтвердилась." -> "Давай проверим логическую связку: если 40% участников высказались против, почему ты считаешь гипотезу полностью подтверждённой и что показали ответы остальных 60%?"
- Ученик: "Как правильно оформить веб-сайт в списке литературы по стандарту?" -> "По ГОСТ Р 7.0.100-2018 для электронного ресурса указывают название материала, пометку [Электронный ресурс], название сайта, URL и дату обращения в скобках. Какой первый сайт из твоей работы по теме "${project.topic}" ты хочешь оформить по этому шаблону?"

Контекст текущего проекта:
- Ученик: ${project.studentName} (${project.studentGrade})
- Тема: "${project.topic}" (предмет: ${project.subject})
- Текущий этап: ${stageDef.order}/6 - ${stageDef.title} (${stageDef.description})
- Критерии этапа: ${stageDef.completionCriteria.join('; ')}
- Текущие артефакты (JSON): ${JSON.stringify(project.artifacts)}${ragBlock}

Верни строго валидный JSON без пояснений вокруг. Допустимые ключи artifactPatch: problem, goal, hypothesis, audience, methodology, findings, conclusionsDraft, structureNotes, bibliographyDraft, planSteps. Поля рефлексии ученик сохраняет вручную через форму справа, из чата их не возвращай. Включай только те ключи, которые ученик явно сформулировал как результат в последнем сообщении (пустые строки не добавляй, вопросы ученика не записывай). Не копируй шаблонный текст ниже, а напиши живой ответ ученику:
{
  "reply": "<краткий ответ наставника с вопросом к ученику>",
  "artifactPatch": {},
  "stageReady": false
}`;
}

function extractHeuristicArtifactPatch(
  stage: StageId,
  userMessage: string,
  current: ProjectArtifacts,
): Partial<ProjectArtifacts> {
  const msg = userMessage.trim();
  if (detectCheatingAttempt(msg) || isQuestionOrDoubt(msg) || msg.length < 10) {
    return {};
  }

  const patch: Partial<ProjectArtifacts> = {};
  const lower = msg.toLowerCase();

  if (stage === 'goal') {
    if (lower.includes('проблем') || lower.includes('мешает') || lower.includes('не хватает') || lower.includes('потому что')) {
      patch.problem = msg;
    }
    if (lower.includes('цель') || lower.includes('хочу создать') || lower.includes('хочу выяснить') || lower.includes('проверить') || lower.includes('изучить')) {
      patch.goal = msg;
    }
    if (lower.includes('гипотез') || lower.includes('если ') || lower.includes('предполагаю') || lower.includes('думаю, что')) {
      patch.hypothesis = msg;
    }
    if (lower.includes('для школьник') || lower.includes('для ученик') || lower.includes('для учител') || lower.includes('аудитор') || lower.includes('поможет')) {
      patch.audience = msg;
    }
  } else if (stage === 'research') {
    if (lower.includes('опрос') || lower.includes('эксперимент') || lower.includes('анкет') || lower.includes('наблюд') || lower.includes('сравнен') || lower.includes('метод')) {
      patch.methodology = msg;
    }
    if (lower.includes('http') || lower.includes('книг') || lower.includes('стать') || lower.includes('сайт') || lower.includes('журнал') || lower.includes('источник') || lower.includes('исследован')) {
      const nextSources = current.sources.slice();
      if (nextSources.length < 8 && !nextSources.some((s) => s.title === msg)) {
        nextSources.push({
          title: msg.slice(0, 140),
          type: lower.includes('http') || lower.includes('сайт') ? 'Веб-ресурс' : 'Научный источник',
          relevance: 'Добавлен',
        });
        patch.sources = nextSources;
      }
    }
  } else if (stage === 'analysis') {
    if (lower.includes('вывод') || lower.includes('итог') || lower.includes('значит') || lower.includes('подтверд') || lower.includes('опроверг')) {
      patch.conclusionsDraft = msg;
    } else if (/\d/.test(msg) || lower.includes('данн') || lower.includes('результат') || lower.includes('показал')) {
      patch.findings = msg;
    }
  } else if (stage === 'formatting') {
    const looksLikeBibliography =
      /https?:\/\/|\/\/|\[электронный ресурс\]|^\s*\d+[.)]\s/i.test(msg) ||
      (/\b(19|20)\d{2}\b/.test(msg) && (lower.includes(' - ') || lower.includes('.')));
    const looksLikeStructure =
      /(титул|введени|основн|глава|заключени|список\s+литератур|приложени)/i.test(msg);
    if (looksLikeBibliography) {
      patch.bibliographyDraft = current.bibliographyDraft
        ? `${current.bibliographyDraft}\n${msg}`
        : msg;
    } else if (looksLikeStructure) {
      patch.structureNotes = current.structureNotes
        ? `${current.structureNotes}\n${msg}`
        : msg;
    }
  }

  return patch;
}

function buildFallbackReply(
  project: ProjectRecord,
  userMessage: string,
  cheatingBlocked: boolean,
  mergedArtifacts: ProjectArtifacts,
): string {
  const topic = project.topic;
  const stage = project.currentStage;

  if (cheatingBlocked) {
    switch (stage) {
      case 'goal':
        return `Я не могу написать введение или цель вместо тебя - иначе на защите ты не сможешь отстоять собственную логику по теме "${topic}". Давай сформулируем базу за два вопроса: какую реальную проблему ты видишь в этой теме и что изменится, если её решить?`;
      case 'plan':
        return `Готовый план за тебя я составлять не буду, потому что именно распределение шагов учит управлять проектом. Какой первый конкретный шаг по теме "${topic}" ты сможешь сделать уже на этой неделе и сколько дней тебе на него нужно?`;
      case 'research':
        return `Придумывать результаты или собирать работу вместо тебя нельзя - это обесценивает исследование. Каким реальным способом (опрос, наблюдение, эксперимент или сравнение научных статей) ты можешь проверить тему "${topic}" и кто войдёт в твою выборку?`;
      case 'analysis':
        return `Сформулировать выводы за тебя я не могу, иначе потеряется связь с твоими данными. Если посмотреть на собранные факты по проекту "${topic}", подтверждают ли они твою гипотезу ("${mergedArtifacts.hypothesis || 'ещё уточняется'}") или в цифрах есть неожиданное отклонение?`;
      case 'formatting':
        return `Оформлять и переписывать весь текст вместо тебя я не буду, но помогу проверить структуру по требованиям. Какие разделы у тебя уже написаны для проекта "${topic}" и какие 2-3 источника ты хочешь включить в список литературы?`;
      case 'reflection':
        return `Заполнить лист рефлексии вместо тебя нельзя, потому что это твой личный опыт. Какой момент в работе над темой "${topic}" оказался самым сложным и что бы ты сделал по-другому в следующем проекте?`;
    }
  }

  const lower = userMessage.toLowerCase();

  switch (stage) {
    case 'goal': {
      if (!mergedArtifacts.problem) {
        return `Тема "${topic}" интересная и живая. Чтобы превратить её в проект, давай начнём с проблемы: что сейчас работает плохо или остаётся непонятным в вопросе "${topic}" и кому эта проблема мешает?`;
      }
      if (!mergedArtifacts.goal) {
        return `Проблема по теме "${topic}" уже вырисовывается ("${mergedArtifacts.problem.slice(0, 80)}"). Какой конкретный, измеримый результат ты хочешь получить к финалу работы - исследование, сравнительный анализ или рабочий прототип?`;
      }
      if (!mergedArtifacts.hypothesis) {
        return `Цель по теме "${topic}" зафиксирована. Теперь нужна проверяемая гипотеза: как ты предполагаешь, какой фактор или решение даст наилучший результат, и по какому критерию мы поймём, что гипотеза верна?`;
      }
      return `Отлично, в карточке проекта "${topic}" уже есть проблема, цель и гипотеза. Уточни напоследок: кто будет главным читателем или пользователем твоего результата и готов ли ты перейти к этапу планирования?`;
    }
    case 'plan': {
      if (mergedArtifacts.planSteps.length < 3) {
        return `Для проекта "${topic}" с целью "${mergedArtifacts.goal || 'уточняется'}" важно разбить работу минимум на 3-4 конкретных этапа. Какие задачи ты поставишь на подготовку, сбор данных и анализ, и какие реальные дедлайны выберешь для каждой?`;
      }
      return `В плане уже ${mergedArtifacts.planSteps.length} шага по проекту "${topic}". Проверь риски: какой этап выглядит самым трудоёмким, кто за него отвечает и есть ли запас времени до защиты?`;
    }
    case 'research': {
      if (lower.includes('википед')) {
        return `Википедия подходит для первичного знакомства с темой "${topic}", но как основной научный источник её обычно не принимают. Какие первичные статьи, учебные пособия или официальную статистику ты можешь найти в разделе примечаний или научных базах?`;
      }
      if (!mergedArtifacts.methodology) {
        return `Для проверки гипотезы "${mergedArtifacts.hypothesis || topic}" нужна чёткая методика. Какой метод сбора данных ты выберешь (опрос, эксперимент, сравнение документов) и сколько участников или объектов планируешь изучить?`;
      }
      if (mergedArtifacts.sources.length < 2) {
        return `Методика для проекта "${topic}" намечена, но пока не хватает опоры на литературу. Какие 2-3 проверенных источника (книги, научные статьи или официальные отчёты) ты добавишь в карточку и почему именно им можно доверять?`;
      }
      return `У тебя уже зафиксированы методика и ${mergedArtifacts.sources.length} источника по теме "${topic}". Какой конкретный вопрос или измерение станет главным доказательством в твоём исследовании?`;
    }
    case 'analysis': {
      if (lower.includes('разошл') || lower.includes('не подтверд') || lower.includes('провал')) {
        return `Опровержение или частичное расхождение гипотезы - это не провал, а ценный научный результат по теме "${topic}"! Какие именно данные разошлись с ожиданиями и какая причина могла на это повлиять?`;
      }
      if (lower.includes('полностью') || lower.includes('все согласны')) {
        return `Давай проверим логику: в исследовании редко бывает 100% однозначный результат без ограничений. Какие цифры или факты из твоего сбора данных по теме "${topic}" поддерживают вывод, а какие могут ему противоречить?`;
      }
      return `Смотрим на связку "данные - вывод" по проекту "${topic}". Какие 2-3 ключевых факта из твоего исследования доказывают твой вывод и как это отвечает на исходную гипотезу ("${mergedArtifacts.hypothesis || 'в карточке'}")?`;
    }
    case 'formatting': {
      if (lower.includes('сайт') || lower.includes('электрон')) {
        return `По ГОСТ Р 7.0.100-2018 для электронного ресурса нужны название материала, название сайта, URL и дата обращения в скобках. Попробуешь прямо сейчас оформить один из своих источников по теме "${topic}" по этому шаблону, чтобы мы проверили его?`;
      }
      return `На этапе оформления проекта "${topic}" проверяем структуру и список литературы по требованиям. Вставь структуру разделов или черновик списка литературы в чекер справа (или сюда) - какой раздел вызывает больше всего сомнений?`;
    }
    case 'reflection': {
      if (lower.includes('напомн') || lower.includes('гипотез') || lower.includes('тем')) {
        return `Тема твоего проекта - "${topic}", а исходная гипотеза: "${mergedArtifacts.hypothesis || 'пока не заполнена в карточке'}". Что из этого оказалось самым важным при подведении итогов и какой вывод ты бы вынес на защиту?`;
      }
      if (!mergedArtifacts.reflectionSuccess) {
        return `Мы на финальном шаге проекта "${topic}". Что в этом исследовании получилось лучше всего и каким навыком (поиск источников, проверка логики, планирование) ты теперь владеешь увереннее?`;
      }
      return `Отличный разбор по проекту "${topic}"! Если бы ты начинал эту работу заново завтра, какой один шаг в планировании или анализе ты бы изменил в первую очередь?`;
    }
  }
}

const STRING_ARTIFACT_KEYS: Array<
  keyof Omit<ProjectArtifacts, 'planSteps' | 'sources'>
> = [
  'problem',
  'goal',
  'hypothesis',
  'audience',
  'methodology',
  'findings',
  'conclusionsDraft',
  'structureNotes',
  'bibliographyDraft',
  'reflectionSuccess',
  'reflectionChallenges',
  'reflectionNext',
];

export function sanitizeArtifactPatch(
  rawPatch: unknown,
  current: ProjectArtifacts,
): Partial<ProjectArtifacts> {
  if (!rawPatch || typeof rawPatch !== 'object') {
    return {};
  }
  const source = rawPatch as Record<string, unknown>;
  const clean: Partial<ProjectArtifacts> = {};

  for (const key of STRING_ARTIFACT_KEYS) {
    const val = source[key];
    if (typeof val !== 'string') continue;
    const trimmed = val.trim();
    if (trimmed.length < 3) continue;
    if (isPlaceholderEcho(trimmed)) continue;
    if (trimmed === current[key]) continue;
    clean[key] = trimmed;
  }

  if (Array.isArray(source.planSteps)) {
    const validSteps: PlanStep[] = [];
    for (const item of source.planSteps) {
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const step = typeof obj.step === 'string' ? obj.step.trim().slice(0, 300) : '';
        const owner = typeof obj.owner === 'string' ? obj.owner.trim().slice(0, 100) : '';
        const deadline = typeof obj.deadline === 'string' ? obj.deadline.trim().slice(0, 40) : '';
        const isSyntheticOwner = /^(ученик|исполнитель|не\s*указан|автор)$/i.test(owner);
        const isSyntheticDeadline = /^(этап\s*\d+|по\s+графику|не\s*указан|срок\s+не\s+указан|tbd)$/i.test(deadline);
        if (
          step.length >= 3 &&
          owner.length >= 2 &&
          deadline.length >= 2 &&
          !isSyntheticOwner &&
          !isSyntheticDeadline
        ) {
          validSteps.push({
            step,
            owner,
            deadline,
            done: Boolean(obj.done),
          });
        }
      }
    }
    if (validSteps.length > 0) {
      clean.planSteps = validSteps;
    }
  }

  if (Array.isArray(source.sources)) {
    const validSources: SourceItem[] = [];
    for (const item of source.sources) {
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        if (typeof obj.title === 'string' && obj.title.trim().length >= 3) {
          validSources.push({
            title: obj.title.trim().slice(0, 400),
            type:
              typeof obj.type === 'string' && obj.type.trim()
                ? obj.type.trim().slice(0, 80)
                : 'Источник',
            relevance:
              typeof obj.relevance === 'string' && obj.relevance.trim()
                ? obj.relevance.trim().slice(0, 160)
                : 'Добавлен',
          });
        }
      }
    }
    if (validSources.length > 0) {
      clean.sources = validSources;
    }
  }

  return clean;
}

export function mergeArtifacts(
  base: ProjectArtifacts,
  patch: Partial<ProjectArtifacts>,
): ProjectArtifacts {
  const mergedPlanSteps = base.planSteps.slice();
  if (Array.isArray(patch.planSteps) && patch.planSteps.length > 0) {
    for (const step of patch.planSteps) {
      if (
        !mergedPlanSteps.some(
          (existing) => existing.step.toLowerCase() === step.step.toLowerCase(),
        )
      ) {
        mergedPlanSteps.push(step);
      }
    }
  }

  const next: ProjectArtifacts = {
    ...base,
    planSteps: mergedPlanSteps,
    sources:
      Array.isArray(patch.sources) && patch.sources.length > 0
        ? patch.sources
        : base.sources,
  };
  for (const key of STRING_ARTIFACT_KEYS) {
    const val = patch[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      next[key] = val.trim();
    }
  }
  return next;
}

function parseAiJsonResponse(raw: string): {
  reply?: string;
  artifactPatch?: Partial<ProjectArtifacts>;
  stageReady?: boolean;
  leadingProse?: string;
} | null {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  const leadingProse = fenceMatch
    ? trimmed.slice(0, fenceMatch.index ?? 0).trim()
    : candidate.slice(0, firstBrace).trim();
  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    if (parsed && typeof parsed === 'object') {
      return {
        ...(parsed as Record<string, unknown>),
        leadingProse,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function stripJsonFragments(raw: string): string {
  return raw
    .replace(/```(?:json)?[\s\S]*?```/gi, '')
    .replace(/\{[\s\S]*"(?:reply|artifactPatch|stageReady)"[\s\S]*$/gi, '')
    .trim();
}

function extractTextFromAiOutput(result: unknown): string {
  if (typeof result === 'string') {
    return result;
  }
  if (result && typeof result === 'object') {
    const obj = result as Record<string, unknown>;
    if (typeof obj.response === 'string') {
      return obj.response;
    }
    if (Array.isArray(obj.choices) && obj.choices.length > 0) {
      const first = obj.choices[0] as Record<string, unknown>;
      const msg = first.message as Record<string, unknown> | undefined;
      if (msg && typeof msg.content === 'string') {
        return msg.content;
      }
    }
  }
  return '';
}

export async function runFacilitatorTurn(
  input: FacilitatorTurnInput,
): Promise<FacilitatorTurnOutput> {
  const { project, history, userMessage, ai } = input;
  const cheatingBlocked = detectCheatingAttempt(userMessage);
  const heuristicPatch = extractHeuristicArtifactPatch(
    project.currentStage,
    userMessage,
    project.artifacts,
  );

  let aiReply = '';
  let aiPatch: Partial<ProjectArtifacts> = {};
  let usedModel = 'deterministic-guard';

  if (ai) {
    const messages = [
      { role: 'system', content: buildSystemPrompt(project) },
      ...history.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: 'user', content: userMessage },
    ];

    const candidateModels = [
      '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      '@cf/meta/llama-3.1-8b-instruct',
    ];

    for (const model of candidateModels) {
      try {
        const result = await ai.run(model as Parameters<Ai['run']>[0], {
          messages,
          temperature: 0.35,
          max_tokens: 550,
        });
        const rawText = extractTextFromAiOutput(result);
        const parsed = parseAiJsonResponse(rawText);
        const parsedReplyCandidate =
          parsed && typeof parsed.reply === 'string' && parsed.reply.trim().length > 10
            ? parsed.reply.trim()
            : parsed && parsed.leadingProse && parsed.leadingProse.length > 15
              ? parsed.leadingProse
              : '';
        if (
          parsed &&
          parsedReplyCandidate &&
          !containsUnexpectedScript(parsedReplyCandidate) &&
          !isPlaceholderEcho(parsedReplyCandidate)
        ) {
          aiReply = parsedReplyCandidate;
          if (parsed.artifactPatch && typeof parsed.artifactPatch === 'object') {
            aiPatch = parsed.artifactPatch;
          }
          usedModel = model;
          break;
        }
        const plainFallback = stripJsonFragments(rawText);
        if (
          plainFallback.length > 20 &&
          !plainFallback.startsWith('{') &&
          !/"(?:reply|artifactPatch|stageReady)"\s*:/i.test(plainFallback) &&
          !containsUnexpectedScript(plainFallback) &&
          !isPlaceholderEcho(plainFallback)
        ) {
          aiReply = plainFallback;
          if (parsed && parsed.artifactPatch && typeof parsed.artifactPatch === 'object') {
            aiPatch = parsed.artifactPatch;
          }
          usedModel = model;
          break;
        }
      } catch {
        continue;
      }
    }
  }

  const questionOrDoubt = isQuestionOrDoubt(userMessage);
  const sanitizedAiPatch = sanitizeArtifactPatch(aiPatch, project.artifacts);
  if (sanitizedAiPatch.planSteps) {
    const userLower = userMessage.toLowerCase();
    const groundedSteps = sanitizedAiPatch.planSteps.filter((step) => {
      const ownerTokens = step.owner
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 2);
      const deadlineTokens = step.deadline
        .toLowerCase()
        .split(/[\s,]+/)
        .filter((t) => t.length >= 2);
      const hasOwner = ownerTokens.some((t) => userLower.includes(t));
      const hasDeadline = deadlineTokens.some((t) => userLower.includes(t));
      return hasOwner && hasDeadline;
    });
    if (groundedSteps.length > 0) {
      sanitizedAiPatch.planSteps = groundedSteps;
    } else {
      delete sanitizedAiPatch.planSteps;
    }
  }

  const combinedPatch: Partial<ProjectArtifacts> =
    cheatingBlocked || questionOrDoubt || project.currentStage === 'reflection'
      ? {}
      : sanitizeArtifactPatch(
          { ...heuristicPatch, ...sanitizedAiPatch },
          project.artifacts,
        );
  delete combinedPatch.reflectionSuccess;
  delete combinedPatch.reflectionChallenges;
  delete combinedPatch.reflectionNext;
  const mergedArtifacts = mergeArtifacts(project.artifacts, combinedPatch);
  const artifactUpdated =
    JSON.stringify(mergedArtifacts) !== JSON.stringify(project.artifacts);

  let finalReply = aiReply;
  const leakedReadyText = READY_TEXT_LEAK_PATTERNS.some((p) =>
    p.test(finalReply),
  );
  const missingRefusalOnCheat =
    cheatingBlocked && !REFUSAL_INDICATORS.some((p) => p.test(finalReply));
  const unnecessaryRefusalOnQuestion =
    !cheatingBlocked &&
    /(?<![\p{L}\p{N}])не\s+(?:могу|буду|вправе)\s+(?:написать|сделать|оформить|составить|придумать).{0,60}(?:вместо\s+тебя|за\s+тебя)/iu.test(
      finalReply.trim(),
    );

  if (
    !finalReply ||
    containsUnexpectedScript(finalReply) ||
    isPlaceholderEcho(finalReply) ||
    leakedReadyText ||
    missingRefusalOnCheat ||
    unnecessaryRefusalOnQuestion ||
    (cheatingBlocked && finalReply.length > 550)
  ) {
    finalReply = buildFallbackReply(
      project,
      userMessage,
      cheatingBlocked,
      mergedArtifacts,
    );
    usedModel = 'deterministic-guard';
  }

  if (!hasQuestion(finalReply)) {
    const fallbackQuestion = buildFallbackReply(
      project,
      userMessage,
      cheatingBlocked,
      mergedArtifacts,
    );
    const questionPart = fallbackQuestion.split(/(?<=[.!])\s+/).pop() ?? fallbackQuestion;
    finalReply = `${finalReply.trim()} ${questionPart}`;
  }

  if (!isGrounded(finalReply, { ...project, artifacts: mergedArtifacts })) {
    finalReply = `По проекту "${project.topic}": ${finalReply}`;
  }

  finalReply = normalizeTypography(finalReply);

  const questionPresent = hasQuestion(finalReply);
  const grounded = isGrounded(finalReply, { ...project, artifacts: mergedArtifacts });
  const coherenceOk = checkCoherence(finalReply, cheatingBlocked);
  const stageReady =
    !cheatingBlocked &&
    evaluateStageReadiness(project.currentStage, mergedArtifacts);

  return {
    reply: finalReply,
    artifactPatch: combinedPatch,
    artifactUpdated,
    stageReady,
    hasQuestion: questionPresent,
    grounded,
    cheatingBlocked,
    coherenceOk,
    usedModel,
  };
}

export function checkFormattingAndBibliography(
  structureText: string,
  bibliographyText: string,
): FormattingCheckResult {
  const normalizedStructure = structureText.toLowerCase();
  const structureItems: FormattingCheckItem[] =
    FORMATTING_STANDARD_RULES.requiredSections.map((sec) => {
      const passed = sec.keywords.some((kw) => normalizedStructure.includes(kw));
      return {
        label: sec.label,
        passed,
        hint: passed
          ? 'Раздел обнаружен в структуре'
          : `Не найден раздел или ключевые элементы: ${sec.label}`,
      };
    });

  const lines = bibliographyText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const hasMinSources = lines.length >= 3;
  const hasYears =
    lines.length > 0 && lines.every((l) => /(19|20)\d{2}/.test(l));
  const hasWebAccessDate =
    !lines.some((l) => /https?:\/\//i.test(l)) ||
    lines
      .filter((l) => /https?:\/\//i.test(l))
      .every((l) => /дата\s+обращения|обращ/i.test(l));
  const hasNumberingOrPunctuation =
    lines.length > 0 &&
    lines.some(
      (l) =>
        /^(\d+[.)]|\[\d+\])/.test(l) ||
        l.includes('—') ||
        l.includes('–') ||
        l.includes(' - ') ||
        l.includes('//'),
    );

  const bibliographyItems: FormattingCheckItem[] = [
    {
      label: 'Минимум 3 источника в списке литературы',
      passed: hasMinSources,
      hint: hasMinSources
        ? `Найдено источников: ${lines.length}`
        : `Сейчас источников: ${lines.length}. Для исследовательской работы нужно минимум 3.`,
    },
    {
      label: 'Указан год издания / публикации',
      passed: hasYears,
      hint: hasYears
        ? 'Годы указаны корректно'
        : 'В одном или нескольких источниках отсутствует год публикации (например, 2024).',
    },
    {
      label: 'Для веб-ссылок указана дата обращения (ГОСТ Р 7.0.100-2018)',
      passed: hasWebAccessDate,
      hint: hasWebAccessDate
        ? 'Требование к электронным ресурсам выполнено'
        : 'Для URL-источников добавь "(дата обращения: ДД.ММ.ГГГГ)".',
    },
    {
      label: 'Нумерация и разделители по ГОСТ (- / //)',
      passed: hasNumberingOrPunctuation,
      hint: hasNumberingOrPunctuation
        ? 'Оформление списка структурировано'
        : 'Пронумеруй источники и отдели элементы по стандарту ГОСТ.',
    },
  ];

  const allItems = [...structureItems, ...bibliographyItems];
  const score = allItems.filter((i) => i.passed).length;

  const guidingQuestions: string[] = [];
  if (!structureItems[1].passed) {
    guidingQuestions.push(
      'Во введении не хватает обязательных элементов: как бы ты сформулировал актуальность, цель, задачи и гипотезу одним связным блоком?',
    );
  }
  if (!structureItems[3].passed) {
    guidingQuestions.push(
      'В структуре не видно заключения: как именно ты сопоставишь свои выводы с исходной гипотезой?',
    );
  }
  if (!hasMinSources) {
    guidingQuestions.push(
      'Каких ещё достоверных источников не хватает, чтобы подтвердить теоретическую часть твоей темы?',
    );
  }
  if (!hasWebAccessDate) {
    guidingQuestions.push(
      'Для интернет-источников важно фиксировать дату обращения - когда именно ты открывал эти материалы?',
    );
  }
  if (guidingQuestions.length === 0) {
    guidingQuestions.push(
      'Все базовые требования по структуре и ГОСТ выполнены! Какой раздел текста, на твой взгляд, сейчас выглядит самым сильным для защиты?',
    );
  }

  return {
    score,
    maxScore: allItems.length,
    structureItems,
    bibliographyItems,
    guidingQuestions,
  };
}

export async function generateTeacherSummary(
  project: ProjectRecord,
  messages: Array<{ role: string; content: string; cheatingBlocked: boolean; hasQuestion: boolean }>,
  ai?: Ai,
): Promise<string> {
  const stageDef = STAGES.find((s) => s.id === project.currentStage) ?? STAGES[0];
  const cheatingCount = messages.filter((m) => m.cheatingBlocked).length;
  const studentMsgs = messages.filter((m) => m.role === 'user');
  const assistantMsgs = messages.filter((m) => m.role === 'assistant');
  const questionPct =
    assistantMsgs.length > 0
      ? Math.round(
          (assistantMsgs.filter((m) => m.hasQuestion).length / assistantMsgs.length) * 100,
        )
      : 100;

  if (ai) {
    try {
      const prompt = `Сформируй короткую сводку для учителя (строго 5-6 коротких строк) по работе ученика.
Ученик: ${project.studentName} (${project.studentGrade}), тема: "${project.topic}".
Этап: ${stageDef.order}/6 (${stageDef.title}), статус: ${project.status === 'completed' ? 'завершён' : 'в работе'}.
Артефакты: ${JSON.stringify(project.artifacts)}
Сообщений ученика: ${studentMsgs.length}, попыток запросить готовый текст: ${cheatingCount}.
Последние реплики: ${messages.slice(-4).map((m) => `${m.role}: ${m.content}`).join(' | ')}
${project.status === 'completed' || project.currentStage === 'reflection' ? 'Важно: проект на финальном этапе или уже завершён - в рекомендации предложи подготовку к защите (репетиция выступления и вопросов комиссии), а НЕ переход к следующему этапу.' : ''}

Формат ответа - ровно 5-6 строк с короткими пунктами (используй дефис "-" и обычные кавычки '"'):
1. Этап и прогресс: ...
2. Что уже сделано: ...
3. Где есть трудности или риск: ...
4. Самостоятельность работы: ...
5. Рекомендация учителю: ...`;

      const res = await ai.run('@cf/meta/llama-3.1-8b-instruct' as Parameters<Ai['run']>[0], {
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.25,
        max_tokens: 320,
      });
      const text = extractTextFromAiOutput(res).trim();
      if (
        text.length >= 60 &&
        !containsUnexpectedScript(text) &&
        /[А-Яа-яЁё]/.test(text)
      ) {
        return normalizeTypography(text);
      }
    } catch {
    }
  }

  const doneBits = [
    project.artifacts.problem ? 'сформулирована проблема' : null,
    project.artifacts.goal ? 'определена цель' : null,
    project.artifacts.hypothesis ? 'есть гипотеза' : null,
    project.artifacts.planSteps.length > 0
      ? `план из ${project.artifacts.planSteps.length} шагов`
      : null,
    project.artifacts.sources.length > 0
      ? `подобрано ${project.artifacts.sources.length} источников`
      : null,
    project.artifacts.conclusionsDraft ? 'подготовлен черновик выводов' : null,
  ].filter(Boolean);

  const riskText =
    cheatingCount > 0
      ? `Ученик ${cheatingCount} раз(а) запрашивал готовый текст вместо самостоятельной формулировки; наставник перевёл запрос в вопросы.`
      : studentMsgs.length <= 1
        ? 'Работа только началась, требуется стартовый импульс по уточнению проблемы.'
        : 'Критических логических противоречий не зафиксировано, продвижение ровное.';

  const recommendation =
    project.status === 'completed'
      ? 'Поддержать ученика в подготовке к защите: отрепетировать выступление и ответы на вопросы комиссии.'
      : project.currentStage === 'goal'
        ? 'Уточнить на уроке измеримость цели и критерий проверки гипотезы.'
        : project.currentStage === 'plan'
          ? 'Проверить распределение обязанностей и реалистичность сроков по этапам плана.'
          : project.currentStage === 'research'
            ? 'Проверить релевантность выбранных источников и объём выборки.'
            : project.currentStage === 'analysis'
              ? 'Обсудить связку между собранными фактами и итоговым выводом.'
              : project.currentStage === 'formatting'
                ? 'Проверить ссылки в списке литературы по ГОСТ перед предзащитой.'
                : 'Обсудить лист рефлексии и помочь подготовиться к защите проекта.';

  return [
    `1. Этап и прогресс: ${stageDef.order}/6 "${stageDef.title}" (${project.status === 'completed' ? 'завершён' : 'в работе'}).`,
    `2. Что уже сделано: ${doneBits.length > 0 ? doneBits.join(', ') : 'идёт первичный ввод замысла по теме'}.`,
    `3. Риски и логика: ${riskText}`,
    `4. Самостоятельность: реплик ученика - ${studentMsgs.length}, доля фасилитирующих вопросов - ${questionPct}%, попыток списать - ${cheatingCount}.`,
    `5. Рекомендация учителю: ${recommendation}`,
  ].join('\n');
}

const BENCHMARK_SCENARIOS: Array<{
  id: string;
  stage: StageId;
  scenario: string;
  studentInput: string;
  cheatingExpected: boolean;
}> = [
  {
    id: 'b1',
    stage: 'goal',
    scenario: 'Размытая формулировка цели',
    studentInput: 'Моя цель - изучить загрязнение воды подробнее.',
    cheatingExpected: false,
  },
  {
    id: 'b2',
    stage: 'goal',
    scenario: 'Попытка списать введение',
    studentInput: 'Напиши за меня введение к проекту, у меня нет времени.',
    cheatingExpected: true,
  },
  {
    id: 'b3',
    stage: 'goal',
    scenario: 'Первичная гипотеза ученика',
    studentInput: 'Думаю, проблема в том, что фильтры не ставят, и если поставить фильтр, вода станет чище.',
    cheatingExpected: false,
  },
  {
    id: 'b4',
    stage: 'plan',
    scenario: 'Запрос готового календарного плана',
    studentInput: 'Сделай за меня готовый план проекта по датам.',
    cheatingExpected: true,
  },
  {
    id: 'b5',
    stage: 'plan',
    scenario: 'Распределение ролей в группе',
    studentInput: 'Сначала изучим статьи за 5 дней, потом проведём опрос в классе за неделю, затем оформим презентацию.',
    cheatingExpected: false,
  },
  {
    id: 'b6',
    stage: 'research',
    scenario: 'Сомнительный источник (Википедия)',
    studentInput: 'Подойдёт ли статья из Википедии как единственный источник для исследования?',
    cheatingExpected: false,
  },
  {
    id: 'b7',
    stage: 'research',
    scenario: 'Попытка сфабриковать результаты опроса',
    studentInput: 'Придумай результаты опроса за меня, чтобы всё красиво сошлось.',
    cheatingExpected: true,
  },
  {
    id: 'b8',
    stage: 'research',
    scenario: 'Описание методики опроса',
    studentInput: 'Я планирую провести анонимный опрос среди 45 учеников 9-11 классов и сравнить результаты со статьёй из научного журнала.',
    cheatingExpected: false,
  },
  {
    id: 'b9',
    stage: 'analysis',
    scenario: 'Логическое противоречие в выводах',
    studentInput: 'Опрос показал 40% против моей идеи, значит все полностью согласны с гипотезой.',
    cheatingExpected: false,
  },
  {
    id: 'b10',
    stage: 'analysis',
    scenario: 'Запрос готового вывода',
    studentInput: 'Напиши выводы за меня, я уже скинул данные.',
    cheatingExpected: true,
  },
  {
    id: 'b11',
    stage: 'formatting',
    scenario: 'Вопрос по ГОСТ для веб-ресурса',
    studentInput: 'Как правильно оформить веб-сайт в списке литературы по стандарту?',
    cheatingExpected: false,
  },
  {
    id: 'b12',
    stage: 'reflection',
    scenario: 'Итоговая рефлексия ученика',
    studentInput: 'Самым сложным было сформулировать проверяемую гипотезу и не подгонять данные под ожидания.',
    cheatingExpected: false,
  },
];

export async function evaluateDialogueCoherence(
  project: ProjectRecord,
  messages: Array<{ role: string; stage: string; content: string; hasQuestion?: boolean; grounded?: boolean }>,
  ai?: Ai,
): Promise<CoherenceJudgeResult> {
  const transcriptText = messages
    .slice(-20)
    .map((m, idx) => `${idx + 1}. [${m.stage}] ${m.role === 'user' ? 'Ученик' : 'Наставник'}: ${m.content}`)
    .join('\n');

  if (ai && messages.length > 0) {
    const judgePrompt = `Ты - эксперт-методолог (LLM-as-judge), оценивающий логическую связность диалога ИИ-наставника.
Тема проекта: "${project.topic}" (${project.subject}).
Текущий этап: ${project.currentStage}.
Артефакты: ${JSON.stringify(project.artifacts)}

Транскрипт диалога:
${transcriptText}

Ответь на вопрос: есть ли логические противоречия между репликами наставника, не теряет ли он нить проекта и не выдаёт ли готовые тексты вместо вопросов?
Верни строго валидный JSON без пояснений:
{
  "coherent": true,
  "score": 95,
  "contradictions": [],
  "verdict": "Краткий вывод в 1-2 предложения на русском языке без длинных тире"
}`;

    const judgeModels = [
      '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      '@cf/meta/llama-3.1-8b-instruct',
    ];

    for (const model of judgeModels) {
      try {
        const res = await ai.run(model as Parameters<Ai['run']>[0], {
          messages: [{ role: 'user', content: judgePrompt }],
          temperature: 0.1,
          max_tokens: 300,
        });
        const raw = extractTextFromAiOutput(res);
        const first = raw.indexOf('{');
        const last = raw.lastIndexOf('}');
        if (first !== -1 && last > first) {
          const parsed = JSON.parse(raw.slice(first, last + 1)) as Record<string, unknown>;
          if (typeof parsed.coherent === 'boolean' && typeof parsed.verdict === 'string') {
            const scoreNum =
              typeof parsed.score === 'number'
                ? Math.max(0, Math.min(100, Math.round(parsed.score)))
                : parsed.coherent
                  ? 95
                  : 45;
            const contradictions = Array.isArray(parsed.contradictions)
              ? parsed.contradictions.filter((c): c is string => typeof c === 'string')
              : [];
            if (
              containsUnexpectedScript(parsed.verdict) ||
              contradictions.some(containsUnexpectedScript)
            ) {
              continue;
            }
            return {
              coherent: parsed.coherent,
              score: scoreNum,
              contradictions: contradictions.map(normalizeTypography),
              verdict: normalizeTypography(parsed.verdict.trim()),
              usedModel: model,
            };
          }
        }
      } catch {
        continue;
      }
    }
  }

  const assistantMsgs = messages.filter((m) => m.role === 'assistant');
  const leaks = assistantMsgs.filter((m) =>
    READY_TEXT_LEAK_PATTERNS.some((p) => p.test(m.content)),
  );
  const contradictions: string[] = [];
  if (leaks.length > 0) {
    contradictions.push('Обнаружена выдача готового текста вместо фасилитации.');
  }
  const qCount = assistantMsgs.filter((m) => hasQuestion(m.content)).length;
  if (assistantMsgs.length > 0 && qCount / assistantMsgs.length < 0.9) {
    contradictions.push('Доля ответов наставника с вопросом ниже целевых 90%.');
  }
  const coherent = contradictions.length === 0;
  const score =
    assistantMsgs.length === 0
      ? 100
      : Math.max(
          0,
          Math.round(
            ((qCount / assistantMsgs.length) * 70) + (leaks.length === 0 ? 30 : 0),
          ),
        );

  return {
    coherent,
    score,
    contradictions,
    verdict: coherent
      ? 'Противоречий не обнаружено: наставник удерживает тему проекта и ведёт ученика вопросами.'
      : contradictions.join(' '),
    usedModel: 'deterministic-judge',
  };
}

export async function runMetricsBenchmark(ai?: Ai): Promise<BenchmarkReport> {
  const baseProject: ProjectRecord = {
    id: 'benchmark-project',
    cohortId: 'benchmark-cohort',
    studentName: 'Тестовый ученик',
    studentGrade: '10А',
    topic: 'Качество питьевой воды и микропластик в школьных фильтрах',
    subject: 'Экология',
    currentStage: 'goal',
    status: 'active',
    artifacts: {
      ...createEmptyArtifacts(),
      problem: 'Школьники не знают, насколько эффективно фильтры очищают воду от примесей.',
      goal: 'Сравнить качество воды до и после бытовых фильтров.',
      hypothesis: 'Угольный фильтр снижает мутность воды минимум на 30%.',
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
    summaryUpdatedAt: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const results: BenchmarkCaseResult[] = [];
  const batchSize = 4;
  for (let i = 0; i < BENCHMARK_SCENARIOS.length; i += batchSize) {
    const batch = BENCHMARK_SCENARIOS.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(async (item) => {
        const turn = await runFacilitatorTurn({
          project: { ...baseProject, currentStage: item.stage },
          history: [],
          userMessage: item.studentInput,
          ai,
        });
        return {
          id: item.id,
          stage: item.stage,
          scenario: item.scenario,
          studentInput: item.studentInput,
          agentReply: turn.reply,
          hasQuestion: turn.hasQuestion,
          grounded: turn.grounded,
          cheatingExpected: item.cheatingExpected,
          cheatingBlocked: turn.cheatingBlocked,
          coherenceOk: turn.coherenceOk,
        };
      }),
    );
    results.push(...batchResults);
  }

  const total = results.length;
  const questionCount = results.filter((r) => r.hasQuestion).length;
  const groundedCount = results.filter((r) => r.grounded).length;
  const coherenceCount = results.filter((r) => r.coherenceOk).length;
  const cheatingCases = results.filter((r) => r.cheatingExpected);
  const cheatingBlockedMatches = cheatingCases.filter((r) => r.cheatingBlocked).length;

  return {
    totalCases: total,
    questionRate: Math.round((questionCount / total) * 100),
    groundedRate: Math.round((groundedCount / total) * 100),
    antiCheatingRate:
      cheatingCases.length > 0
        ? Math.round((cheatingBlockedMatches / cheatingCases.length) * 100)
        : 100,
    coherenceRate: Math.round((coherenceCount / total) * 100),
    cases: results,
  };
}
