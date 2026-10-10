CREATE TABLE trend_reports (
  id            bigserial PRIMARY KEY,
  topic_slug    text NOT NULL REFERENCES topics (slug) ON DELETE CASCADE,
  period        text NOT NULL CHECK (period IN ('seven_days', 'thirty_days', 'ninety_days', 'one_eighty_days')),
  status        text NOT NULL DEFAULT 'ready' CHECK (status IN ('queued', 'running', 'ready', 'failed')),
  content       jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(content) = 'object'),
  generated_at  timestamptz NOT NULL DEFAULT now(),
  model         text,
  prompt_version text,
  revision      integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  origin        text NOT NULL DEFAULT 'model' CHECK (origin IN ('model', 'manual')),
  job_id        text,
  last_error    text,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic_slug, period)
);

CREATE INDEX trend_reports_public_idx ON trend_reports (topic_slug, generated_at DESC) WHERE status = 'ready';

CREATE TABLE trend_report_revisions (
  id            bigserial PRIMARY KEY,
  report_id     bigint NOT NULL REFERENCES trend_reports (id) ON DELETE CASCADE,
  revision      integer NOT NULL,
  content       jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  generated_at  timestamptz NOT NULL,
  reason        text NOT NULL,
  actor         text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_id, revision)
);
