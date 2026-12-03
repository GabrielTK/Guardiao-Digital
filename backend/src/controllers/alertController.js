import db from '../database/db.js';

export function listAlerts(req, res) {
  try {
    const rows = db.prepare(`
      SELECT alerts.*, analyses.message, analyses.risk_level, analyses.scam_type,
             analyses.summary, analyses.recommendations, analyses.created_at as analysis_created_at
      FROM alerts
      JOIN analyses ON analyses.id = alerts.analysis_id
      ORDER BY alerts.created_at DESC, alerts.id DESC
    `).all();

    return res.json(rows.map(formatAlert));
  } catch (err) {
    console.error('[alertController] Erro ao listar alertas:', err);
    return res.status(500).json({ error: 'Não foi possível carregar os alertas.' });
  }
}

export function createAlert(req, res) {
  try {
    const { analysisId, guardianId } = req.body || {};

    if (!analysisId) {
      return res.status(400).json({ error: 'Informe a análise relacionada ao alerta.' });
    }

    const analysis = db.prepare('SELECT * FROM analyses WHERE id = ?').get(analysisId);
    if (!analysis) {
      return res.status(404).json({ error: 'Análise não encontrada.' });
    }

    let guardian = null;
    if (guardianId) {
      guardian = db.prepare('SELECT * FROM guardians WHERE id = ?').get(guardianId);
    } else {
      guardian = db.prepare('SELECT * FROM guardians WHERE user_id = 1 ORDER BY created_at ASC LIMIT 1').get();
    }

    if (!guardian) {
      return res.status(400).json({ error: 'Nenhum familiar cadastrado. Cadastre um familiar antes de enviar o alerta.' });
    }

    // Evita alertas repetidos se a pessoa tocar duas vezes no botão.
    const existing = db.prepare('SELECT * FROM alerts WHERE analysis_id = ? AND guardian_id = ?').get(analysis.id, guardian.id);
    if (existing) {
      return res.status(200).json({
        id: existing.id,
        status: existing.status,
        guardianName: existing.guardian_name,
        message: `${guardian.name} já foi avisado(a) sobre esta mensagem.`,
        createdAt: existing.created_at,
      });
    }

    const stmt = db.prepare(`
      INSERT INTO alerts (analysis_id, guardian_id, guardian_name, status)
      VALUES (?, ?, ?, 'enviado')
    `);
    const info = stmt.run(analysis.id, guardian.id, guardian.name);
    const saved = db.prepare('SELECT * FROM alerts WHERE id = ?').get(info.lastInsertRowid);

    return res.status(201).json({
      id: saved.id,
      status: saved.status,
      guardianName: saved.guardian_name,
      message: `Alerta enviado para ${guardian.name}.`,
      createdAt: saved.created_at,
    });
  } catch (err) {
    console.error('[alertController] Erro ao criar alerta:', err);
    return res.status(500).json({ error: 'Não foi possível enviar o alerta. Tente novamente.' });
  }
}

function formatAlert(row) {
  return {
    id: row.id,
    status: row.status,
    guardianName: row.guardian_name,
    createdAt: row.created_at,
    analysis: {
      id: row.analysis_id,
      message: row.message,
      riskLevel: row.risk_level,
      scamType: row.scam_type,
      summary: row.summary,
      recommendations: safeParse(row.recommendations),
      createdAt: row.analysis_created_at,
    },
  };
}

function safeParse(value) {
  try {
    return JSON.parse(value) || [];
  } catch {
    return [];
  }
}
