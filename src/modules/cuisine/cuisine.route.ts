import express from 'express';
import { cuisineController } from './cuisine.controller';
import { authenticate, requireRole } from '../../middlewares/auth';

const router = express.Router();

router
  .get('/', cuisineController.getAllCuisines)
  .post(
    '/',
    authenticate,
    requireRole('ADMIN'),
    cuisineController.createCuisine,
  )
  .get('/:id', cuisineController.getCuisine)
  .patch(
    '/:id/status',
    authenticate,
    requireRole('ADMIN'),
    cuisineController.updateCuisineStatus,
  )
  .patch(
    '/:id',
    authenticate,
    requireRole('ADMIN'),
    cuisineController.updateCuisine,
  )
  .delete(
    '/:id',
    authenticate,
    requireRole('ADMIN'),
    cuisineController.deleteCuisine,
  );

export { router as cuisineRouter };
