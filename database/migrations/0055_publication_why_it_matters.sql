ALTER TABLE publications
  ADD COLUMN why_it_matters jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(why_it_matters) = 'array');
