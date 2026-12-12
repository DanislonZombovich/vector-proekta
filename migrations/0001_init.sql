CREATE TABLE IF NOT EXISTS cohorts (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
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
);

CREATE TABLE IF NOT EXISTS messages (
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
);

CREATE TABLE IF NOT EXISTS stage_transitions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  from_stage TEXT NOT NULL,
  to_stage TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_projects_cohort_id ON projects(cohort_id);
CREATE INDEX IF NOT EXISTS idx_messages_project_id ON messages(project_id);
CREATE INDEX IF NOT EXISTS idx_transitions_project_id ON stage_transitions(project_id);
