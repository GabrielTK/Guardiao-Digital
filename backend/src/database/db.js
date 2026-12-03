// database/db.js
// Usa o módulo nativo node:sqlite (Node.js >= 22.5, experimental).
// Não requer nenhuma dependência externa (npm install).

import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', '..', 'data');

// DB_PATH permite trocar o arquivo (ou usar ":memory:" nos testes automatizados).
const dbPath = process.env.DB_PATH || path.join(dataDir, 'guardiao.db');

if (dbPath !== ':memory:' && !fs.existsSync(path.dirname(dbPath))) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

const db = new DatabaseSync(dbPath);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL DEFAULT 'Usuário Padrão',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS guardians (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL DEFAULT 1,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    relationship TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL DEFAULT 1,
    message TEXT NOT NULL,
    risk_level TEXT NOT NULL,
    scam_type TEXT,
    summary TEXT,
    indicators TEXT,
    recommendations TEXT,
    source TEXT NOT NULL DEFAULT 'fallback',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    analysis_id INTEGER NOT NULL,
    guardian_id INTEGER,
    guardian_name TEXT,
    status TEXT NOT NULL DEFAULT 'enviado',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (analysis_id) REFERENCES analyses(id),
    FOREIGN KEY (guardian_id) REFERENCES guardians(id)
  );

  CREATE INDEX IF NOT EXISTS idx_alerts_analysis ON alerts(analysis_id);
  CREATE INDEX IF NOT EXISTS idx_analyses_created ON analyses(created_at);
`);

// Garante que exista um usuário padrão (MVP sem sistema de login)
const existingUser = db.prepare('SELECT id FROM users WHERE id = 1').get();
if (!existingUser) {
  db.prepare("INSERT INTO users (id, name) VALUES (1, 'Usuário Padrão')").run();
}

export default db;
