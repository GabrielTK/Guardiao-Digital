import './env.js'; // sempre a primeira importação: carrega o .env antes dos demais módulos
import { createApp } from './app.js';
import './database/db.js'; // garante que o banco seja inicializado no boot

const PORT = process.env.PORT || 3001;
// Por padrão só aceita conexões do próprio computador. Os dados (mensagens recebidas) são
// pessoais e esta API não tem login. Para abrir para a rede local, defina HOST=0.0.0.0
// e inclua o endereço usado em ALLOWED_HOSTS.
const HOST = process.env.HOST || '127.0.0.1';

const server = createApp();

server.listen(PORT, HOST, () => {
  console.log('=======================================================');
  console.log('  GuardiãoDigital - servidor rodando');
  console.log(`  http://localhost:${PORT}`);
  console.log(`  Modo IA: ${process.env.ANTHROPIC_API_KEY ? 'API real configurada (com piso de segurança local)' : 'FALLBACK / DEMONSTRAÇÃO (sem chave de API)'}`);
  console.log(`  Leitor de prints: ${process.env.GEMINI_API_KEY ? 'ATIVADO (Gemini)' : 'DESATIVADO - GEMINI_API_KEY não encontrada no arquivo backend/.env'}`);
  if (HOST !== '127.0.0.1') console.log(`  ATENÇÃO: escutando em ${HOST} (acessível pela rede)`);
  console.log('=======================================================');
});

function shutdown() {
  console.log('\nEncerrando servidor...');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
