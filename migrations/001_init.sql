-- StudyForge AI — schema inicial
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  name text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

CREATE TABLE password_resets (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE user_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  onboarded boolean NOT NULL DEFAULT false,
  daily_minutes int NOT NULL DEFAULT 120 CHECK (daily_minutes BETWEEN 15 AND 960),
  study_days int[] NOT NULL DEFAULT '{1,2,3,4,5}',
  level text NOT NULL DEFAULT 'iniciante',
  goal text NOT NULL DEFAULT '',
  difficulties text NOT NULL DEFAULT '',
  focus_minutes int NOT NULL DEFAULT 25 CHECK (focus_minutes BETWEEN 5 AND 120),
  break_minutes int NOT NULL DEFAULT 5 CHECK (break_minutes BETWEEN 1 AND 60),
  weekly_goal_minutes int NOT NULL DEFAULT 600,
  target_score int NOT NULL DEFAULT 70 CHECK (target_score BETWEEN 1 AND 100),
  active_project_id uuid
);

CREATE TABLE study_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  exam_date date,
  plan_generated_on date,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX study_projects_user_idx ON study_projects(user_id);

-- Cada envio de edital (original ou retificação) é uma versão.
CREATE TABLE edital_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version int NOT NULL,
  filename text NOT NULL,
  mime text NOT NULL,
  size_bytes int NOT NULL,
  storage_path text NOT NULL,
  sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'uploaded'
    CHECK (status IN ('uploaded','processing','review','confirmed','error','superseded')),
  error text,
  pages jsonb,
  ocr_used boolean NOT NULL DEFAULT false,
  method text,
  analysis jsonb,
  diff jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  UNIQUE (project_id, version)
);
CREATE INDEX edital_versions_project_idx ON edital_versions(project_id);

-- Disciplinas, assuntos e subassuntos em uma única árvore.
CREATE TABLE syllabus_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES syllabus_nodes(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('subject','topic','subtopic')),
  title text NOT NULL,
  weight numeric,
  question_count int,
  position int NOT NULL DEFAULT 0,
  source_page int,
  source_excerpt text,
  flags text[] NOT NULL DEFAULT '{}',
  origin_version_id uuid REFERENCES edital_versions(id) ON DELETE SET NULL,
  removed_in_version_id uuid REFERENCES edital_versions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX syllabus_nodes_project_idx ON syllabus_nodes(project_id);
CREATE INDEX syllabus_nodes_parent_idx ON syllabus_nodes(parent_id);

CREATE TABLE learning_progress (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES syllabus_nodes(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started','learning','reviewing','developing','mastered','reinforce')),
  mastery real NOT NULL DEFAULT 0,
  lessons_seen int NOT NULL DEFAULT 0,
  self_rating int CHECK (self_rating BETWEEN 1 AND 5),
  teaching_variant int NOT NULL DEFAULT 0,
  last_studied_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, node_id)
);

CREATE TABLE materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES syllabus_nodes(id) ON DELETE CASCADE,
  title text NOT NULL,
  kind text NOT NULL,
  source_name text NOT NULL,
  url text NOT NULL,
  snippet text NOT NULL DEFAULT '',
  body text,
  license text,
  match_level text NOT NULL CHECK (match_level IN ('exact','partial','complementary','unrelated')),
  match_score real NOT NULL,
  match_reason text NOT NULL,
  reliability text NOT NULL,
  published_at timestamptz,
  verified_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (node_id, url)
);
CREATE INDEX materials_project_idx ON materials(project_id);

CREATE TABLE lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES syllabus_nodes(id) ON DELETE CASCADE,
  variant int NOT NULL DEFAULT 0,
  mode text NOT NULL CHECK (mode IN ('ai','sources')),
  content jsonb NOT NULL,
  sources jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lessons_node_idx ON lessons(user_id, node_id);

CREATE TABLE questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES syllabus_nodes(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('mcq','tf','open')),
  stem text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]',
  answer text NOT NULL,
  explanation text NOT NULL,
  option_explanations jsonb NOT NULL DEFAULT '[]',
  concept text NOT NULL DEFAULT '',
  difficulty int NOT NULL DEFAULT 2 CHECK (difficulty BETWEEN 1 AND 5),
  -- real: prova oficial; adapted: adaptada; ai: gerada por IA; auto: gerada por regra a partir de fonte; user: criada pelo aluno
  origin text NOT NULL CHECK (origin IN ('real','adapted','ai','auto','user')),
  source_ref text,
  banca text,
  year int,
  favorite boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (origin NOT IN ('real','adapted') OR source_ref IS NOT NULL)
);
CREATE INDEX questions_project_idx ON questions(project_id);
CREATE INDEX questions_node_idx ON questions(node_id);

CREATE TABLE simulados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('diagnostic','subject','topic','full','review','adaptive')),
  title text NOT NULL,
  time_limit_min int NOT NULL,
  question_ids uuid[] NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  score real,
  results jsonb
);
CREATE INDEX simulados_project_idx ON simulados(user_id, project_id);

CREATE TABLE question_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES syllabus_nodes(id) ON DELETE CASCADE,
  simulado_id uuid REFERENCES simulados(id) ON DELETE CASCADE,
  chosen text NOT NULL,
  correct boolean NOT NULL,
  confidence int CHECK (confidence BETWEEN 1 AND 3),
  time_ms int,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX question_attempts_user_idx ON question_attempts(user_id, created_at);
CREATE INDEX question_attempts_node_idx ON question_attempts(node_id);

CREATE TABLE flashcards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES syllabus_nodes(id) ON DELETE CASCADE,
  front text NOT NULL,
  back text NOT NULL,
  origin text NOT NULL CHECK (origin IN ('ai','auto','user','error')),
  fsrs jsonb NOT NULL,
  due timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX flashcards_due_idx ON flashcards(user_id, due);

CREATE TABLE flashcard_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  flashcard_id uuid NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 4),
  state_before int NOT NULL,
  retrievability real,
  scheduled_days real NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX flashcard_reviews_user_idx ON flashcard_reviews(user_id, reviewed_at);

CREATE TABLE study_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES study_projects(id) ON DELETE CASCADE,
  node_id uuid REFERENCES syllabus_nodes(id) ON DELETE SET NULL,
  kind text NOT NULL,
  minutes int NOT NULL CHECK (minutes BETWEEN 1 AND 600),
  ended_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX study_sessions_user_idx ON study_sessions(user_id, ended_at);

CREATE TABLE plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES study_projects(id) ON DELETE CASCADE,
  day date NOT NULL,
  node_id uuid REFERENCES syllabus_nodes(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('learn','practice','review','simulado')),
  minutes int NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','skipped','missed')),
  position int NOT NULL DEFAULT 0,
  manual boolean NOT NULL DEFAULT false
);
CREATE INDEX plan_items_day_idx ON plan_items(user_id, project_id, day);

CREATE TABLE xp_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount int NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX xp_events_user_idx ON xp_events(user_id, created_at);

CREATE TABLE achievements (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code text NOT NULL,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code)
);

CREATE TABLE teacher_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES syllabus_nodes(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX teacher_messages_idx ON teacher_messages(user_id, node_id, created_at);

CREATE TABLE ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent text NOT NULL,
  model text NOT NULL,
  input_tokens int NOT NULL,
  output_tokens int NOT NULL,
  cost_usd numeric(10,5) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_user_idx ON ai_usage(user_id, created_at);
