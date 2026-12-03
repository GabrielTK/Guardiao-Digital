@echo off
chcp 65001 >nul
title GuardiaoDigital
cd /d "%~dp0backend"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo O Node.js nao esta instalado. Baixe a versao LTS em https://nodejs.org e instale.
  echo Depois, de dois cliques neste arquivo de novo.
  echo.
  pause
  exit /b 1
)

if not exist ".env" copy ".env.example" ".env" >nul

echo.
echo Iniciando o GuardiaoDigital...
echo Para ENCERRAR, feche esta janela.
echo.
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3001"
node --experimental-sqlite src/server.js
pause
