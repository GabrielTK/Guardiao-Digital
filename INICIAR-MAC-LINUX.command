#!/bin/bash
cd "$(dirname "$0")/backend" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "O Node.js não está instalado. Baixe a versão LTS em https://nodejs.org e instale."
  read -r -p "Aperte Enter para fechar."
  exit 1
fi

[ -f .env ] || cp .env.example .env

echo "Iniciando o GuardiãoDigital... Para ENCERRAR, feche esta janela (ou Ctrl+C)."
( sleep 3; (open http://localhost:3001 || xdg-open http://localhost:3001) >/dev/null 2>&1 ) &
node --experimental-sqlite src/server.js
