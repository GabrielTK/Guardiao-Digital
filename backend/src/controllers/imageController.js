import { extractTextFromImage } from '../services/ocrService.js';

// POST /api/extract-text  { image: "data:image/jpeg;base64,..." }  ->  { text, truncated }
// A imagem NÃO é guardada: é lida e descartada. Só o texto volta para a tela.
export async function extractText(req, res) {
  try {
    const { image } = req.body || {};
    const result = await extractTextFromImage(image);
    return res.json(result);
  } catch (err) {
    if (err.code && err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error('[imageController] Erro ao ler imagem:', err);
    return res.status(500).json({ error: 'Não foi possível ler a imagem. Tente novamente.' });
  }
}
