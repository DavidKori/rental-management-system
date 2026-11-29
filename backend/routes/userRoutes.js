import express from 'express';
const router = express.Router();

import {getMyProfile,createUser,getAllUsers,getUserById,updateUser,deleteUser,createLandlord}from '../controllers/userController.js';
//import { protect } from'../middleware/authMiddleware.js';

// Create landlord (public)
router.post('/register-landlord', createLandlord);

// All routes require authentication
//router.use(protect);

// Get logged-in user's profile
router.get('/profile', getMyProfile);

// Create tenant (landlord only)
router.post('/', createUser);


// Get all tenants under logged-in landlord
router.get('/', getAllUsers);

// Get one user
router.get('/:id', getUserById);

// Update user
router.put('/:id', updateUser);

// Deactivate tenant
router.delete('/:id', deleteUser);

export default router;