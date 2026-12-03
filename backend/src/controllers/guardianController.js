import db from '../database/db.js';

const MAX_GUARDIANS = 5;
const MAX_TEXT = 80;

export function listGuardians(req, res) {
  try {
    const rows = db.prepare('SELECT * FROM guardians WHERE user_id = 1 ORDER BY created_at DESC, id DESC').all();
    return res.json(rows.map(formatGuardian));
  } catch (err) {
    console.error('[guardianController] Erro ao listar familiares:', err);
    return res.status(500).json({ error: 'Não foi possível carregar os familiares cadastrados.' });
  }
}

export function createGuardian(req, res) {
  try {
    const { name, phone, relationship } = req.body || {};

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Informe o nome do familiar.' });
    }
    if (!phone || typeof phone !== 'string' || !phone.trim()) {
      return res.status(400).json({ error: 'Informe o telefone do familiar.' });
    }
    if (!relationship || typeof relationship !== 'string' || !relationship.trim()) {
      return res.status(400).json({ error: 'Informe o grau de parentesco.' });
    }

    if (name.trim().length > MAX_TEXT || relationship.trim().length > MAX_TEXT) {
      return res.status(400).json({ error: 'Nome e parentesco devem ter no máximo 80 letras.' });
    }
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 11) {
      return res.status(400).json({ error: 'Informe o telefone com DDD, por exemplo (41) 99999-9999.' });
    }
    const { total } = db.prepare('SELECT COUNT(*) AS total FROM guardians WHERE user_id = 1').get();
    if (Number(total) >= MAX_GUARDIANS) {
      return res.status(400).json({ error: `Você pode cadastrar até ${MAX_GUARDIANS} familiares. Exclua um para adicionar outro.` });
    }

    const stmt = db.prepare(
      'INSERT INTO guardians (user_id, name, phone, relationship) VALUES (1, ?, ?, ?)'
    );
    const info = stmt.run(name.trim(), phone.trim(), relationship.trim());
    const saved = db.prepare('SELECT * FROM guardians WHERE id = ?').get(info.lastInsertRowid);

    return res.status(201).json(formatGuardian(saved));
  } catch (err) {
    console.error('[guardianController] Erro ao cadastrar familiar:', err);
    return res.status(500).json({ error: 'Não foi possível cadastrar o familiar. Tente novamente.' });
  }
}

export function deleteGuardian(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Familiar inválido.' });
    }

    const guardian = db.prepare('SELECT * FROM guardians WHERE id = ? AND user_id = 1').get(id);
    if (!guardian) {
      return res.status(404).json({ error: 'Familiar não encontrado.' });
    }

    // Os alertas antigos guardam o nome do familiar, então o histórico continua
    // legível. Só desligamos a referência para não violar a chave estrangeira.
    db.prepare('UPDATE alerts SET guardian_id = NULL WHERE guardian_id = ?').run(id);
    db.prepare('DELETE FROM guardians WHERE id = ?').run(id);

    return res.json({ message: `${guardian.name} foi removido(a) da sua lista.`, id });
  } catch (err) {
    console.error('[guardianController] Erro ao excluir familiar:', err);
    return res.status(500).json({ error: 'Não foi possível excluir o familiar. Tente novamente.' });
  }
}

function formatGuardian(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    relationship: row.relationship,
    createdAt: row.created_at,
  };
}
