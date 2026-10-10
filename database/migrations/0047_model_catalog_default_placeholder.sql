-- The generic default option is a model identity placeholder, not a provider model ID.
UPDATE model_catalog
SET model_id = '', updated_at = now()
WHERE id = 'default' AND model_id = 'default' AND updated_by IN ('migration', 'model-config-import');
