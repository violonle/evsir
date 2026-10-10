-- Entity graph evidence is attached to AIHot articles and is read only through the public projection.
ALTER TABLE publications ADD COLUMN entity_graph_indexed_at timestamptz;
CREATE INDEX publications_entity_graph_backlog_idx ON publications (article_id)
  WHERE entity_graph_indexed_at IS NULL;

CREATE TABLE entities (
  id            text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  name          text NOT NULL,
  entity_type   text NOT NULL DEFAULT 'company' CHECK (entity_type IN ('company', 'product', 'technology', 'person', 'event')),
  aliases       text[] NOT NULL DEFAULT '{}',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE entity_mentions (
  entity_id     text NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
  article_id    text NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_id, article_id)
);
CREATE INDEX entity_mentions_article_idx ON entity_mentions (article_id, entity_id);

-- Edges mean that both structured subjects occur in one article. The article is the evidence;
-- public queries still apply publication visibility and the selected-item release gate.
CREATE TABLE entity_relations (
  from_entity_id text NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
  to_entity_id   text NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
  article_id     text NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  relation_type  text NOT NULL DEFAULT 'co_mentioned' CHECK (relation_type = 'co_mentioned'),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (from_entity_id, to_entity_id, article_id),
  CHECK (from_entity_id < to_entity_id)
);
CREATE INDEX entity_relations_from_idx ON entity_relations (from_entity_id, to_entity_id);
CREATE INDEX entity_relations_to_idx ON entity_relations (to_entity_id, from_entity_id);
