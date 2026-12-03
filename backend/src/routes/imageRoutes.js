import { extractText } from '../controllers/imageController.js';

export function registerImageRoutes(router) {
  router.post('/api/extract-text', extractText);
}
