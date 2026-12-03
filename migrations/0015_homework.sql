-- MPA 课程作业：学生在首页地图下方的「作业气泡」里手写提交，教师按 0–10 分制批阅
--
-- 与 works（材料提交）分开存：
--   works 交的是现成文件（PDF / Word），批阅给三档结论并可能上展示板；
--   homework 交的是当场写的 Markdown 答案，必填姓名 / 学号 / 题干，批阅只给分数与可选评语。
-- 作业不公开：只有学生本人与教师 / 管理员看得到，列表接口没有「所有人可见」分支。
CREATE TABLE IF NOT EXISTS homework (
  id            TEXT    PRIMARY KEY,
  author_id     INTEGER NOT NULL,
  author_name   TEXT,                                  -- 提交时的账号名，便于教师核对是谁交的
  student_name  TEXT    NOT NULL,                      -- 学生手填的姓名（与账号昵称分开）
  student_no    TEXT    NOT NULL,                      -- 学号
  assigned_date TEXT    NOT NULL,                      -- 作业日期 YYYY-MM-DD，默认当天
  problem       TEXT    NOT NULL,                      -- 问题题干
  body          TEXT    NOT NULL,                      -- Markdown 答案正文
  status        TEXT    NOT NULL DEFAULT 'submitted',   -- submitted | graded
  score         INTEGER,                               -- 0–10，批阅后才有
  comment       TEXT,                                  -- 可选评语
  reviewer_id   INTEGER,
  reviewer_name TEXT,
  reviewed_at   TEXT,
  created_at    TEXT    NOT NULL,
  updated_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_homework_author ON homework(author_id, created_at);
CREATE INDEX IF NOT EXISTS idx_homework_queue ON homework(status, created_at);
