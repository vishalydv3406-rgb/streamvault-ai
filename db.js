import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
export const root = path.resolve(process.env.DATA_DIR || "data");
fs.mkdirSync(root, { recursive: true });
const db = new DatabaseSync(path.join(root, "vault.sqlite"));
db.exec(`
PRAGMA busy_timeout=8000;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,hash TEXT);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,owner TEXT,expires INTEGER,device TEXT);
CREATE TABLE IF NOT EXISTS videos(id TEXT PRIMARY KEY,owner TEXT,title TEXT,size INTEGER,created INTEGER,status TEXT DEFAULT 'Uploading',progress REAL DEFAULT 0,worker TEXT,heartbeat INTEGER,attempts INTEGER DEFAULT 0,error TEXT,duration REAL,levels TEXT,ai TEXT DEFAULT 'No captions',fingerprint TEXT);
CREATE TABLE IF NOT EXISTS parts(video TEXT,n INTEGER,hash TEXT,PRIMARY KEY(video,n));
CREATE TABLE IF NOT EXISTS cues(video TEXT,start REAL,end REAL,text TEXT);
CREATE TABLE IF NOT EXISTS slides(video TEXT,start REAL,end REAL,text TEXT);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY,video TEXT,start REAL,text TEXT);
CREATE TABLE IF NOT EXISTS plays(id TEXT PRIMARY KEY,video TEXT,session TEXT,expires INTEGER,position REAL DEFAULT 0,watched REAL DEFAULT 0,updated INTEGER,started INTEGER,latency INTEGER,stalls INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS events(owner TEXT,created INTEGER,detail TEXT);
CREATE INDEX IF NOT EXISTS cue_video ON cues(video,start);
CREATE INDEX IF NOT EXISTS owner_videos ON videos(owner,created);
CREATE INDEX IF NOT EXISTS play_video ON plays(video,updated);
`);
export const run = (sql, ...args) => db.prepare(sql).run(...args),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args);
export function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    let value = fn();
    db.exec("COMMIT");
    return value;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export const chunk = 8 * 1024 * 1024;
export function setCues(id, rows, label) {
  transaction(() => {
    run("delete from cues where video=?", id);
    for (let r of rows)
      run("insert into cues values(?,?,?,?)", id, r.start, r.end, r.text);
    run("update videos set ai=? where id=?", label, id);
  });
}
