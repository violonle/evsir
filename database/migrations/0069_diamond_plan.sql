-- 0069_diamond_plan.sql: 手动会员 plan 支持 diamond
ALTER TABLE reader_manual_memberships DROP CONSTRAINT IF EXISTS reader_manual_memberships_plan_check;
ALTER TABLE reader_manual_memberships ADD CONSTRAINT reader_manual_memberships_plan_check CHECK (plan IN ('premium', 'diamond'));
