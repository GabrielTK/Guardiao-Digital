import { listGuardians, createGuardian, deleteGuardian } from '../controllers/guardianController.js';

export function registerGuardianRoutes(router) {
  router.get('/api/guardian', listGuardians);
  router.post('/api/guardian', createGuardian);
  router.delete('/api/guardian/:id', deleteGuardian);
}
