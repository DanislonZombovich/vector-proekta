import {
  BenchmarkReport,
  CohortRecord,
  CoherenceJudgeResult,
  FormattingCheckResult,
  MessageRecord,
  PlatformMetricsOverview,
  ProjectArtifacts,
  ProjectRecord,
  StageChecklist,
  StageId,
  StudentDashboardRow,
} from '../shared/types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof (data as { error?: string }).error === 'string'
        ? (data as { error: string }).error
        : 'Ошибка запроса к серверу';
    throw new Error(message);
  }
  return data as T;
}

export function fetchCohorts(): Promise<{ cohorts: CohortRecord[] }> {
  return requestJson('/api/cohorts');
}

export function createCohort(payload: {
  title: string;
  teacherName: string;
  subject: string;
}): Promise<{ cohort: CohortRecord }> {
  return requestJson('/api/cohorts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchCohortByCode(
  code: string,
): Promise<{ cohort: CohortRecord }> {
  return requestJson(`/api/cohorts/${encodeURIComponent(code)}`);
}

export function fetchCohortDashboard(code: string): Promise<{
  cohort: CohortRecord;
  students: StudentDashboardRow[];
  metrics: PlatformMetricsOverview;
}> {
  return requestJson(`/api/cohorts/${encodeURIComponent(code)}/dashboard`);
}

export function joinProjectByInvite(payload: {
  inviteCode: string;
  studentName: string;
  studentGrade: string;
  topic: string;
  subject: string;
}): Promise<{ projectId: string; cohortCode: string }> {
  return requestJson('/api/projects/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchProjectDetail(projectId: string): Promise<{
  project: ProjectRecord;
  cohort: CohortRecord | null;
  messages: MessageRecord[];
  stats: {
    questionRate: number;
    cheatingBlockedCount: number;
    groundedCount: number;
  };
}> {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}`);
}

export function sendFacilitatorMessage(
  projectId: string,
  message: string,
): Promise<{
  userMessage: MessageRecord;
  assistantMessage: MessageRecord;
  artifacts: ProjectArtifacts;
  checklist: StageChecklist;
  stageReady: boolean;
  stats: {
    questionRate: number;
    cheatingBlockedCount: number;
    groundedCount: number;
  };
}> {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}

export function changeProjectStage(
  projectId: string,
  targetStage: StageId,
  markCurrentComplete = true,
): Promise<{
  currentStage: StageId;
  status: 'active' | 'completed';
  checklist: StageChecklist;
}> {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/stage`, {
    method: 'POST',
    body: JSON.stringify({ targetStage, markCurrentComplete }),
  });
}

export function saveProjectArtifacts(
  projectId: string,
  patch: Partial<ProjectArtifacts>,
): Promise<{ artifacts: ProjectArtifacts; checklist?: StageChecklist }> {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/artifacts`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function completeProject(projectId: string): Promise<{
  status: 'completed';
  checklist: StageChecklist;
}> {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/complete`, {
    method: 'POST',
  });
}

export function checkProjectFormatting(
  projectId: string,
  structureText: string,
  bibliographyText: string,
): Promise<{
  result: FormattingCheckResult;
  artifacts: ProjectArtifacts;
  checklist: StageChecklist;
}> {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/check-formatting`,
    {
      method: 'POST',
      body: JSON.stringify({ structureText, bibliographyText }),
    },
  );
}

export function generateSummaryForProject(projectId: string): Promise<{
  summary: string;
  summaryUpdatedAt: string;
}> {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/summary`, {
    method: 'POST',
  });
}

export function saveTeacherComment(
  projectId: string,
  comment: string,
): Promise<{ teacherComment: string }> {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/teacher-comment`,
    {
      method: 'POST',
      body: JSON.stringify({ comment }),
    },
  );
}

export function evaluateProjectCoherence(
  projectId: string,
): Promise<{ evaluation: CoherenceJudgeResult }> {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/evaluate-coherence`,
    { method: 'POST' },
  );
}

export function runQualityBenchmark(): Promise<{ report: BenchmarkReport }> {
  return requestJson('/api/metrics/benchmark', { method: 'POST' });
}
