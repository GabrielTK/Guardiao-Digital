import { listAlerts, createAlert } from '../controllers/alertController.js';

export function registerAlertRoutes(router) {
  router.get('/api/alerts', listAlerts);
  router.post('/api/alerts', createAlert);
}
