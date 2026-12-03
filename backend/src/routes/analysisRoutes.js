import { createAnalysis, listAnalyses, getAnalysis, deleteAnalysis, clearAnalyses } from '../controllers/analysisController.js';

export function registerAnalysisRoutes(router) {
  router.post('/api/analyze', createAnalysis);
  router.get('/api/analyses', listAnalyses);
  router.get('/api/analyses/:id', getAnalysis);
  router.delete('/api/analyses/:id', deleteAnalysis);
  router.delete('/api/analyses', clearAnalyses);
}
