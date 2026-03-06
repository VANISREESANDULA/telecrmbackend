const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  changePassword,
  getTelecallersWorkload,
  getActiveSalesAssociates,
} = require('../controllers/usersController');
const { getUserAssignmentHistory } = require('../controllers/leadsController');
const { importUsers } = require('../controllers/importController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const multer = require('multer');

// Configure multer for file uploads
const upload = multer({ storage: multer.memoryStorage() });

// Validation rules
const updateUserValidation = [
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('role').optional().isIn(['SUPER_ADMIN', 'ADMIN', 'TELECALLER', 'SALES_ASSOCIATE']).withMessage('Invalid role'),
  body('experience_level').optional().isInt({ min: 0 }).withMessage('Experience level must be a positive integer'),
  body('performance_score').optional().isFloat({ min: 0, max: 100 }).withMessage('Performance score must be between 0 and 100'),
  body('capacity').optional().isInt({ min: 1 }).withMessage('Capacity must be at least 1'),
  body('is_active').optional().isBoolean().withMessage('is_active must be a boolean'),
];

const changePasswordValidation = [
  body('old_password').optional().notEmpty().withMessage('Old password is required'),
  body('new_password').isLength({ min: 6 }).withMessage('New password must be at least 6 characters'),
];

// Import users from Excel
router.post(
  '/import',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN'),
  upload.single('file'),
  importUsers
);

// Routes
router.get('/', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), getAllUsers);
router.get('/telecallers/workload', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), getTelecallersWorkload);
router.get('/sales-associates', authenticate, getActiveSalesAssociates);
router.get('/:id/history', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), getUserAssignmentHistory);
router.get('/:id', authenticate, getUserById);
router.put('/:id', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), updateUserValidation, validate, updateUser);
router.delete('/:id', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), deleteUser);
router.post('/:id/change-password', authenticate, changePasswordValidation, validate, changePassword);
router.post('/', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), updateUserValidation, validate, createUser);

module.exports = router;
