import db from '../database/db.js';
import { analyzeMessage, MAX_MESSAGE_LENGTH } from '../services/aiService.js';

const HISTORY_LIMIT = 200; // evita devolver um histórico gigante de uma vez

export async function createAnalysis(req, res) {
  try {
    const { message } = req.body || {};

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'A mensagem não pode estar vazia.' });
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({ error: 'A mensagem é muito grande. Envie um trecho menor.' });
    }

    const result = await analyzeMessage(message);

    const stmt = db.prepare(`
      INSERT INTO analyses (user_id, message, risk_level, scam_type, summary, indicators, recommendations, source)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(
      message.trim(),
      result.riskLevel,
      result.scamType,
      result.summary,
      JSON.stringify(result.indicators),
      JSON.stringify(result.recommendations),
      result.source
    );

    const saved = db.prepare('SELECT * FROM analyses WHERE id = ?').get(info.lastInsertRowid);

    return res.status(201).json(formatAnalysis(saved));
  } catch (err) {
    if (err.code === 'EMPTY_MESSAGE') {
      return res.status(400).json({ error: 'A mensagem não pode estar vazia.' });
    }
    if (err.code === 'MESSAGE_TOO_LONG') {
      return res.status(400).json({ error: 'A mensagem é muito grande. Envie um trecho menor.' });
    }
    console.error('[analysisController] Erro ao analisar mensagem:', err);
    return res.status(500).json({ error: 'Não foi possível realizar a análise. Tente novamente.' });
  }
}

export function listAnalyses(req, res) {
  try {
    const rows = db.prepare('SELECT * FROM analyses ORDER BY created_at DESC, id DESC LIMIT ?').all(HISTORY_LIMIT);
    return res.json(rows.map(formatAnalysis));
  } catch (err) {
    console.error('[analysisController] Erro ao listar análises:', err);
    return res.status(500).json({ error: 'Não foi possível carregar o histórico.' });
  }
}

export function getAnalysis(req, res) {
  try {
    const { id } = req.params;
    const row = db.prepare('SELECT * FROM analyses WHERE id = ?').get(id);
    if (!row) {
      return res.status(404).json({ error: 'Análise não encontrada.' });
    }
    return res.json(formatAnalysis(row));
  } catch (err) {
    console.error('[analysisController] Erro ao buscar análise:', err);
    return res.status(500).json({ error: 'Não foi possível carregar a análise.' });
  }
}

// Privacidade: a pessoa pode apagar o que foi guardado. Os alertas ligados à análise saem junto
// (eles contêm a mensagem), tudo dentro de uma transação para não ficar pela metade.
function withTransaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function deleteAnalysis(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Análise inválida.' });
    }
    const row = db.prepare('SELECT id FROM analyses WHERE id = ?').get(id);
    if (!row) {
      return res.status(404).json({ error: 'Análise não encontrada.' });
    }
    withTransaction(() => {
      db.prepare('DELETE FROM alerts WHERE analysis_id = ?').run(id);
      db.prepare('DELETE FROM analyses WHERE id = ?').run(id);
    });
    return res.json({ message: 'Análise apagada.', id });
  } catch (err) {
    console.error('[analysisController] Erro ao apagar análise:', err);
    return res.status(500).json({ error: 'Não foi possível apagar a análise. Tente novamente.' });
  }
}

export function clearAnalyses(req, res) {
  try {
    const count = withTransaction(() => {
      db.prepare('DELETE FROM alerts').run();
      return Number(db.prepare('DELETE FROM analyses').run().changes);
    });
    return res.json({ message: 'Histórico apagado.', deleted: count });
  } catch (err) {
    console.error('[analysisController] Erro ao apagar histórico:', err);
    return res.status(500).json({ error: 'Não foi possível apagar o histórico. Tente novamente.' });
  }
}

function formatAnalysis(row) {
  return {
    id: row.id,
    message: row.message,
    riskLevel: row.risk_level,
    scamType: row.scam_type,
    summary: row.summary,
    indicators: safeParse(row.indicators),
    recommendations: safeParse(row.recommendations),
    source: row.source,
    createdAt: row.created_at,
  };
}

function safeParse(value) {
  try {
    return JSON.parse(value) || [];
  } catch {
    return [];
  }
}
