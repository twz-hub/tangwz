-- 限频计数器：单条原子 UPSERT 按分钟桶计数（key=IP 前缀分类，上限见 index.ts）。
-- 背景：情侣口令为自选短数值口令需要硬限频；ratelimits 绑定在本环境实测不计数
-- （telemetry 绑定同样），改走 D1 原子计数（与留言板频控同款可靠模式）。
CREATE TABLE IF NOT EXISTS rate_limit (
  key    TEXT PRIMARY KEY,
  bucket INTEGER NOT NULL,
  count  INTEGER NOT NULL DEFAULT 0
);
