import { attachProviderId, requireRole } from './../../middlewares/auth';
import express from 'express';
import { providerController } from './provider.controller';
import { authenticate } from '../../middlewares/auth';

const router = express.Router();

/* -- PROTECTED: Admin Routes -- */
router
  .get(
    '/admin',
    authenticate,
    requireRole('ADMIN'),
    providerController.findAllAdminProviders,
  )
  .get(
    '/admin/:id',
    authenticate,
    requireRole('ADMIN'),
    providerController.getAdminProviderById,
  )
  .delete(
    '/admin/:id',
    authenticate,
    requireRole('ADMIN'),
    providerController.deleteProviderById,
  );

/* -- PROTECTED: Provider Routes -- */
router
  .post('/provider', authenticate, requireRole('PROVIDER'), providerController.createProvideProfile)
  .get(
    '/provider',
    authenticate,
    attachProviderId,
    providerController.findProviderByUserId,
  )
  // .get(
  //   '/provider/user/:userId',
  //   authenticate,
  //   attachProviderId,
  //   providerController.findProviderByUserId,
  // )
  .patch('/provider/:id', providerController.updateProviderProfile);

/* --- PUBLIC --- */
router
  .get('/featured', providerController.findAllFeaturedPublicProviders)
  .get('/:id', providerController.getPublicProviderById)
  .get('/', providerController.findAllPublicProviders);

export const providerRoutes = router;
