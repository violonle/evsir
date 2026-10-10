-- Reader-authored lightweight industry opinions attached to public article pages.
CREATE TABLE article_opinions (
  id             bigserial PRIMARY KEY,
  article_id     text NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  user_key       text NOT NULL,
  user_label     text,
  industry_tag   text NOT NULL CHECK (industry_tag IN ('利好', '利空', '炒作', '转折', '观望')),
  content        varchar(200) NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 200),
  insight_count  integer NOT NULL DEFAULT 0 CHECK (insight_count >= 0),
  agree_count    integer NOT NULL DEFAULT 0 CHECK (agree_count >= 0),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX article_opinions_recent_idx ON article_opinions (article_id, created_at DESC, id DESC);
CREATE INDEX article_opinions_user_recent_idx ON article_opinions (user_key, created_at DESC);

CREATE TABLE article_opinion_interactions (
  id          bigserial PRIMARY KEY,
  opinion_id  bigint NOT NULL REFERENCES article_opinions (id) ON DELETE CASCADE,
  user_key    text NOT NULL,
  action      text NOT NULL CHECK (action IN ('agree', 'insight', 'disagree')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (opinion_id, user_key, action)
);

CREATE INDEX article_opinion_interactions_opinion_idx ON article_opinion_interactions (opinion_id);
