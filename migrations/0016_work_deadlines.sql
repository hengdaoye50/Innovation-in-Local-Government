-- 材料提交截止时间：后台按课程（以及《政治学原理》期中作业）设置，精确到分钟
--
-- target 形如 "course:地方政府创新" / "kind:politics-midterm"；
-- deadline 存 UTC 的 ISO 8601（取整到分钟），页面按浏览者本地时区显示。
-- 所选分钟本身仍可提交（比较时加 60 秒宽限），到下一分钟才真正截止。
CREATE TABLE IF NOT EXISTS work_deadlines (
  target       TEXT PRIMARY KEY,
  deadline     TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  updated_by   INTEGER,
  updated_name TEXT
);
