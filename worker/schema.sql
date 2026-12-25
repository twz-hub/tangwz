-- Tangwz API 数据库结构（D1 / SQLite）
-- 本地初始化：npm run db:init
-- 线上初始化：npx wrangler d1 execute tangwz --remote --file worker/schema.sql

-- 设备心跳：每台设备一行，心跳时 upsert last_seen；author 决定显示在谁的主页
CREATE TABLE IF NOT EXISTS devices (
  device_id   TEXT PRIMARY KEY,          -- 设备标识，如 pc / phone
  name        TEXT NOT NULL,             -- 展示名
  device_type TEXT NOT NULL DEFAULT 'pc',-- pc / phone（决定在线判定阈值）
  author      TEXT NOT NULL DEFAULT 'tangwz', -- tangwz / lixq
  last_seen   INTEGER NOT NULL,          -- 最近一次心跳的 unix 毫秒
  battery     INTEGER,                   -- 电量百分比，可为空
  charging    INTEGER                    -- 是否充电 0/1，可为空
);

-- 博客文章：Markdown 原文入库，渲染在前端；author 只能管理自己添加的
CREATE TABLE IF NOT EXISTS posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,        -- URL 标识，小写字母数字连字符
  title      TEXT NOT NULL,
  summary    TEXT NOT NULL DEFAULT '',
  content_md TEXT NOT NULL,               -- Markdown 原文
  tags       TEXT NOT NULL DEFAULT '',    -- 逗号分隔
  status     TEXT NOT NULL DEFAULT 'published', -- published / draft
  author     TEXT NOT NULL DEFAULT 'tangwz',    -- tangwz / lixq
  created_at INTEGER NOT NULL,            -- unix 毫秒
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_created ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_created ON posts (status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_updated ON posts (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_author_updated ON posts (author, updated_at DESC, id DESC);

-- 情侣空间动态：公开读，双人口令写，发布归属口令身份
CREATE TABLE IF NOT EXISTS couple_moments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  author     TEXT NOT NULL,               -- 发布者（tangwz / lixq）
  content    TEXT NOT NULL,
  images     TEXT NOT NULL DEFAULT '[]',  -- 图片 data URL / 本站图床 URL 的 JSON 数组（最多 4 张）
  mood       TEXT NOT NULL DEFAULT '',    -- 可选心情
  created_at INTEGER NOT NULL             -- unix 毫秒
);

-- 情侣空间设置：单行表（id 恒为 1），管理台保存后 /love 页面以这里为准
CREATE TABLE IF NOT EXISTS couple_profile (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  name1       TEXT NOT NULL DEFAULT '',
  name2       TEXT NOT NULL DEFAULT '',
  avatar1     TEXT NOT NULL DEFAULT '',   -- 头像的 data URL 或图片地址
  avatar2     TEXT NOT NULL DEFAULT '',
  anniversary TEXT NOT NULL DEFAULT '',   -- YYYY-MM-DD
  quotes      TEXT NOT NULL DEFAULT ''    -- 每日情话，每行一句
);

-- 留言板：访客留言，公开读写（写入有 60s/IP 频率限制），删除需管理令牌
CREATE TABLE IF NOT EXISTS guestbook (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nickname   TEXT NOT NULL,
  content    TEXT NOT NULL,
  ip         TEXT NOT NULL DEFAULT '',    -- 仅用于频率限制，不对外返回
  created_at INTEGER NOT NULL,
  parent_id  INTEGER
);

CREATE INDEX IF NOT EXISTS idx_guestbook_ip_created ON guestbook (ip, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_guestbook_created ON guestbook (created_at DESC, id DESC);

-- 情侣纪念日/倒数日：repeat=1 表示每年重复（生日、纪念日）；author 只能管理自己添加的
CREATE TABLE IF NOT EXISTS couple_dates (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  title  TEXT NOT NULL,
  date   TEXT NOT NULL,                   -- YYYY-MM-DD（首次日期，repeat 时取月日）
  repeat INTEGER NOT NULL DEFAULT 0,
  author TEXT NOT NULL DEFAULT 'tangwz',
  created_at INTEGER NOT NULL
);

-- 情侣心愿清单：done=1 表示已实现；author 只能管理自己添加的
CREATE TABLE IF NOT EXISTS couple_wishes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  content    TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  author     TEXT NOT NULL DEFAULT 'tangwz',
  created_at INTEGER NOT NULL
);

-- 共同清单（想做的事）：done=1 已完成；author 只能管理自己添加的
CREATE TABLE IF NOT EXISTS couple_todos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  content    TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  author     TEXT NOT NULL DEFAULT 'tangwz',
  created_at INTEGER NOT NULL
);

-- 系统设置：单行表（id 恒为 1），后台保存后全站页面以此覆盖 config 默认值
CREATE TABLE IF NOT EXISTS site_settings (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  tangwz_avatar TEXT NOT NULL DEFAULT '',   -- Tangwz 主页头像（data URL 或地址），空 = 用 config
  lixq_avatar   TEXT NOT NULL DEFAULT '',   -- Lixq 主页头像，空 = 用首字母占位
  tangwz_city   TEXT NOT NULL DEFAULT '',   -- Tangwz 主页天气城市，空 = 用 config
  lixq_city     TEXT NOT NULL DEFAULT '',   -- Lixq 主页天气城市，空 = 用 config
  notice        TEXT NOT NULL DEFAULT '',   -- 博客侧栏公告，空 = 用 config
  now_text      TEXT NOT NULL DEFAULT ''    -- 博客侧栏"此刻"，空 = 用 config
);

-- 限频计数器：单条原子 UPSERT 按分钟桶计数（key=IP 前缀分类，上限见 index.ts）。
-- 背景：ratelimits 绑定在本环境实测不计数，改走 D1 原子计数（与留言板频控同款可靠模式）。
-- auth:<ip> 认证请求（30/分钟）；tel:<ip> 遥测上报（10/分钟）。
CREATE TABLE IF NOT EXISTS rate_limit (
  key    TEXT PRIMARY KEY,
  bucket INTEGER NOT NULL,                  -- 分钟桶：floor(epoch / 60000)
  count  INTEGER NOT NULL DEFAULT 0
);

-- 小窝私密手账：双人口令阅读，作者本人编辑；版本号防止同时保存互相覆盖。
CREATE TABLE IF NOT EXISTS nest_journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book TEXT NOT NULL CHECK (book IN ('diary', 'daily', 'album')),
  title TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  mood TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  photos TEXT NOT NULL DEFAULT '[]',
  photo_count INTEGER NOT NULL DEFAULT 0,
  author TEXT NOT NULL CHECK (author IN ('tangwz', 'lixq')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_nest_journal_book_date ON nest_journal (book, entry_date DESC, id DESC);

-- Private shared journeys; only one can be in planning at a time.
CREATE TABLE IF NOT EXISTS couple_trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  destination TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planning', 'completed')),
  itinerary TEXT NOT NULL DEFAULT '[]',
  checklist TEXT NOT NULL DEFAULT '[]',
  author TEXT NOT NULL CHECK (author IN ('tangwz', 'lixq')),
  journal_id INTEGER REFERENCES nest_journal(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_couple_trips_one_planning ON couple_trips(status) WHERE status = 'planning';
CREATE INDEX IF NOT EXISTS idx_couple_trips_dates ON couple_trips(start_date DESC, id DESC);

CREATE TABLE IF NOT EXISTS couple_trip_todos (
  trip_id INTEGER NOT NULL REFERENCES couple_trips(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  todo_id INTEGER NOT NULL REFERENCES couple_todos(id) ON DELETE CASCADE,
  author TEXT NOT NULL CHECK (author IN ('tangwz', 'lixq')),
  operation_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY (trip_id, item_id)
);

CREATE TABLE IF NOT EXISTS couple_places (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  visited_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  photos TEXT NOT NULL DEFAULT '[]',
  photo_count INTEGER NOT NULL DEFAULT 0,
  author TEXT NOT NULL CHECK (author IN ('tangwz', 'lixq')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_couple_places_date ON couple_places(visited_on DESC, id DESC);
