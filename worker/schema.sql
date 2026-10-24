-- Tangwz API 数据库结构（D1 / SQLite）
-- 本地初始化：npm run db:init
-- 线上初始化：npx wrangler d1 execute tangwz --remote --file worker/schema.sql

-- 设备心跳：每台设备一行，心跳时 upsert last_seen
CREATE TABLE IF NOT EXISTS devices (
  device_id   TEXT PRIMARY KEY,          -- 设备标识，如 pc / phone
  name        TEXT NOT NULL,             -- 展示名
  device_type TEXT NOT NULL DEFAULT 'pc',-- pc / phone（决定在线判定阈值）
  last_seen   INTEGER NOT NULL,          -- 最近一次心跳的 unix 毫秒
  battery     INTEGER,                   -- 电量百分比，可为空
  charging    INTEGER                    -- 是否充电 0/1，可为空
);

-- 博客文章：Markdown 原文入库，渲染在前端
CREATE TABLE IF NOT EXISTS posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,        -- URL 标识，小写字母数字连字符
  title      TEXT NOT NULL,
  summary    TEXT NOT NULL DEFAULT '',
  content_md TEXT NOT NULL,               -- Markdown 原文
  tags       TEXT NOT NULL DEFAULT '',    -- 逗号分隔
  status     TEXT NOT NULL DEFAULT 'published', -- published / draft
  created_at INTEGER NOT NULL,            -- unix 毫秒
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_created ON posts (created_at DESC);

-- 情侣空间动态：只有两人能读写（共享口令鉴权）
CREATE TABLE IF NOT EXISTS couple_moments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  author     TEXT NOT NULL,               -- 发布者名字（config.couple.names 之一）
  content    TEXT NOT NULL,
  mood       TEXT NOT NULL DEFAULT '',    -- 可选心情
  created_at INTEGER NOT NULL             -- unix 毫秒
);
