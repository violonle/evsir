CREATE TABLE article_trend_votes (
  article_id    text NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  user_key      text NOT NULL,
  option        varchar(80) NOT NULL,
  changed_count smallint NOT NULL DEFAULT 0 CHECK (changed_count BETWEEN 0 AND 3),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (article_id, user_key)
);

CREATE INDEX article_trend_votes_article_idx ON article_trend_votes (article_id, option);
