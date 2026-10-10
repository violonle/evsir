ALTER TABLE selectbench_results
  ALTER COLUMN score TYPE numeric(5, 2) USING score::numeric(5, 2),
  ADD COLUMN score_detail jsonb;
