ALTER TABLE entities
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS entities_active_type_idx
  ON entities (active, entity_type, name);

CREATE TABLE editorial_tags (
  id bigserial PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('category', 'topic')),
  name text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT true,
  position integer NOT NULL DEFAULT 0,
  created_by text NOT NULL,
  updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, name)
);

CREATE INDEX editorial_tags_active_position_idx
  ON editorial_tags (kind, active, position, name);
CREATE INDEX editorial_tags_aliases_idx
  ON editorial_tags USING gin (aliases);

INSERT INTO editorial_tags (kind, name, aliases, active, position, created_by, updated_by) VALUES
  ('category', '产业产经', ARRAY['融资', '并购'], true, 0, 'system', 'system'),
  ('category', '车型资讯', '{}', true, 1, 'system', 'system'),
  ('category', '智驾/智舱', '{}', true, 2, 'system', 'system'),
  ('category', '三电/底盘', '{}', true, 3, 'system', 'system'),
  ('category', '数码/IT', '{}', true, 4, 'system', 'system'),
  ('category', 'AI', ARRAY['ai'], true, 5, 'system', 'system'),
  ('category', '其他', '{}', true, 6, 'system', 'system'),
  ('topic', '新车发布', ARRAY['新车', '新车型'], true, 0, 'system', 'system'),
  ('topic', '销量交付', '{}', true, 1, 'system', 'system'),
  ('topic', '新能源汽车', ARRAY['新能源车', '电动车', '电动汽车'], true, 2, 'system', 'system'),
  ('topic', '纯电动', '{}', true, 3, 'system', 'system'),
  ('topic', '插电混动', '{}', true, 4, 'system', 'system'),
  ('topic', '增程式', '{}', true, 5, 'system', 'system'),
  ('topic', '比亚迪刀片电池', '{}', true, 6, 'system', 'system'),
  ('topic', '智能驾驶', ARRAY['智驾'], true, 7, 'system', 'system'),
  ('topic', '辅助驾驶', '{}', true, 8, 'system', 'system'),
  ('topic', '自动驾驶', '{}', true, 9, 'system', 'system'),
  ('topic', '端到端智驾', ARRAY['端到端'], true, 10, 'system', 'system'),
  ('topic', '城市领航', '{}', true, 11, 'system', 'system'),
  ('topic', '智能座舱', ARRAY['智舱', '座舱'], true, 12, 'system', 'system'),
  ('topic', '动力电池', ARRAY['电池'], true, 13, 'system', 'system'),
  ('topic', '固态电池', ARRAY['固态'], true, 14, 'system', 'system'),
  ('topic', '换电网络', ARRAY['换电'], true, 15, 'system', 'system'),
  ('topic', '快充', ARRAY['充电'], true, 16, 'system', 'system'),
  ('topic', '电驱', '{}', true, 17, 'system', 'system'),
  ('topic', '底盘', '{}', true, 18, 'system', 'system'),
  ('topic', '车规芯片', '{}', true, 19, 'system', 'system'),
  ('topic', '供应链', '{}', true, 20, 'system', 'system'),
  ('topic', '汽车出海', ARRAY['车企出海'], true, 21, 'system', 'system'),
  ('topic', '汽车制造', '{}', true, 22, 'system', 'system'),
  ('topic', '产业政策', ARRAY['政策', '监管'], true, 23, 'system', 'system'),
  ('topic', '智能网联', '{}', true, 24, 'system', 'system'),
  ('topic', '国产操作系统', '{}', true, 25, 'system', 'system'),
  ('topic', '消费电子', '{}', true, 26, 'system', 'system'),
  ('topic', '软件', '{}', true, 27, 'system', 'system'),
  ('topic', '云计算', '{}', true, 28, 'system', 'system'),
  ('topic', '互联网', '{}', true, 29, 'system', 'system'),
  ('topic', '大模型', '{}', true, 31, 'system', 'system'),
  ('topic', '国产芯片', '{}', true, 32, 'system', 'system'),
  ('topic', '算力', '{}', true, 33, 'system', 'system'),
  ('topic', '机器人', '{}', true, 34, 'system', 'system');
