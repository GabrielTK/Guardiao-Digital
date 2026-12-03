// services/imageReader.js
// Prepara a foto/captura de tela escolhida pela pessoa: confere o tipo, reduz o tamanho
// (celulares geram fotos de vários MB) e devolve um "data URL" JPEG leve para enviar ao servidor.

const MAX_SIDE = 1600;        // maior lado, em pixels: suficiente para ler texto de conversa
const JPEG_QUALITY = 0.85;
const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024; // recusa arquivos absurdos antes de tentar abrir

export class ImageError extends Error {}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new ImageError('Não foi possível abrir essa imagem.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new ImageError('Não foi possível abrir essa imagem. Use uma foto ou captura de tela (JPG, PNG ou WebP).'));
    img.src = dataUrl;
  });
}

/**
 * @param {File} file
 * @returns {Promise<{ dataUrl: string, width: number, height: number }>}
 */
export async function prepareImage(file) {
  if (!file || !String(file.type).startsWith('image/')) {
    throw new ImageError('Escolha uma foto ou captura de tela (JPG, PNG ou WebP).');
  }
  if (file.size > MAX_ORIGINAL_BYTES) {
    throw new ImageError('Essa imagem é muito grande. Tente uma captura de tela.');
  }

  const original = await readAsDataUrl(file);
  const img = await loadImage(original);

  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  // JPEG não tem transparência: fundo branco evita áreas pretas em PNG com transparência.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return { dataUrl: canvas.toDataURL('image/jpeg', JPEG_QUALITY), width, height };
}
