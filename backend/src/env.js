// env.js
// Carrega o arquivo .env (sem depender do pacote "dotenv").
// Importado como PRIMEIRA linha do server.js, para que as variáveis já existam
// quando os demais módulos (banco de dados, IA) forem carregados.

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const envPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');

// Erro comum no Windows: o Bloco de Notas salva ".env" como ".env.txt".
if (!fs.existsSync(envPath) && fs.existsSync(envPath + '.txt')) {
  console.warn('[env] Achei ".env.txt", mas o nome certo é ".env" (sem .txt). Renomeie o arquivo.');
}

if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf-8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}
