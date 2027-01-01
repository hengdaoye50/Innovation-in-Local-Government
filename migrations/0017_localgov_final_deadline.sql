-- 《地方政府创新》期末作业的提交截止时间：2027-01-28 23:59（北京时间）
-- 系统按分钟设置，到所选分钟结束前仍可提交，即覆盖到 23:59:59。
-- deadline 存 UTC ISO：2027-01-28 23:59:00+08 = 2027-01-28T15:59:00.000Z
-- 只在还没有这一条时写入，避免覆盖之后在后台手动改过的时间。
INSERT OR IGNORE INTO work_deadlines (target, deadline, updated_at, updated_by, updated_name)
VALUES (
  'kind:localgov-final',
  '2027-01-28T15:59:00.000Z',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  NULL,
  'migration 0017'
);
