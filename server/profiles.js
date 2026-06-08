// 用户档案与累计积分 —— SQLite 持久化（事务原子累加 + 对局流水审计）
// API 与原文件版一致：upsertProfile / getProfile / applyResult / leaderboard
import Database from 'better-sqlite3';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'data');
mkdirSync(DIR, { recursive: true });
const DB_PATH = process.env.PROFILES_DB || join(DIR, 'qipai.db');

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL'); // 写前日志：更好的并发与崩溃安全
db.pragma('synchronous = NORMAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS profiles (
    player_id  TEXT PRIMARY KEY,
    name       TEXT,
    score      INTEGER NOT NULL DEFAULT 0,
    games      INTEGER NOT NULL DEFAULT 0,
    wins       INTEGER NOT NULL DEFAULT 0,
    losses     INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_profiles_score ON profiles(score DESC);

  CREATE TABLE IF NOT EXISTS games (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ts         INTEGER,
    room_id    TEXT,
    winner     TEXT,
    base       INTEGER,
    multiplier INTEGER,
    detail     TEXT  -- JSON: [{playerId, delta, win}]
  );
`);

const stmts = {
  get: db.prepare('SELECT * FROM profiles WHERE player_id = ?'),
  insert: db.prepare(
    `INSERT INTO profiles (player_id, name, score, games, wins, losses, updated_at)
     VALUES (@player_id, @name, 0, 0, 0, 0, @updated_at)
     ON CONFLICT(player_id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`
  ),
  apply: db.prepare(
    `INSERT INTO profiles (player_id, name, score, games, wins, losses, updated_at)
     VALUES (@player_id, @name, @delta, 1, @win, @loss, @updated_at)
     ON CONFLICT(player_id) DO UPDATE SET
       score = score + @delta,
       games = games + 1,
       wins = wins + @win,
       losses = losses + @loss,
       updated_at = @updated_at`
  ),
  logGame: db.prepare(
    `INSERT INTO games (ts, room_id, winner, base, multiplier, detail)
     VALUES (@ts, @room_id, @winner, @base, @multiplier, @detail)`
  ),
  top: db.prepare('SELECT name, score, games, wins FROM profiles ORDER BY score DESC, wins DESC LIMIT ?'),
};

function row2profile(r) {
  if (!r) return null;
  return { playerId: r.player_id, name: r.name, score: r.score, games: r.games, wins: r.wins, losses: r.losses };
}

export function upsertProfile(playerId, name) {
  if (!playerId) return null;
  stmts.insert.run({ player_id: playerId, name: (name || '玩家').slice(0, 12), updated_at: Date.now() });
  return row2profile(stmts.get.get(playerId));
}

export function getProfile(playerId) {
  return playerId ? row2profile(stmts.get.get(playerId)) : null;
}

// entries: [{ playerId, delta, win }]；meta: { roomId, winner, base, multiplier }（可选，记流水）
export const applyResult = db.transaction((entries, meta) => {
  const now = Date.now();
  for (const e of entries) {
    if (!e.playerId) continue;
    stmts.apply.run({
      player_id: e.playerId,
      name: '玩家',
      delta: e.delta,
      win: e.win ? 1 : 0,
      loss: e.win ? 0 : 1,
      updated_at: now,
    });
  }
  if (meta) {
    stmts.logGame.run({
      ts: now,
      room_id: meta.roomId || '',
      winner: meta.winner || '',
      base: meta.base || 0,
      multiplier: meta.multiplier || 1,
      detail: JSON.stringify(entries),
    });
  }
});

export function leaderboard(n = 10) {
  return stmts.top.all(n);
}

// 一次性迁移：若存在旧 profiles.json 且 DB 为空，则导入
(function migrateLegacy() {
  try {
    const count = db.prepare('SELECT COUNT(*) c FROM profiles').get().c;
    const legacy = join(DIR, 'profiles.json');
    if (count === 0 && existsSync(legacy)) {
      const data = JSON.parse(readFileSync(legacy, 'utf8'));
      const ins = db.prepare(
        `INSERT OR IGNORE INTO profiles (player_id, name, score, games, wins, losses, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      const tx = db.transaction((rows) => {
        for (const p of rows) ins.run(p.playerId, p.name, p.score || 0, p.games || 0, p.wins || 0, p.losses || 0, p.updatedAt || Date.now());
      });
      tx(Object.values(data));
      console.log(`[profiles] 已从旧 profiles.json 迁移 ${Object.keys(data).length} 条档案到 SQLite`);
    }
  } catch (e) {
    console.error('[profiles] 迁移失败:', e.message);
  }
})();
