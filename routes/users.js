const express = require('express');
const { body, validationResult, query } = require('express-validator');

const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { authenticateToken, requireAdmin, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

// Validation rules
const updateUserValidation = [
  body('username')
    .optional()
    .isLength({ min: 3, max: 30 })
    .withMessage('Username must be between 3 and 30 characters')
    .matches(/^[a-zA-Z0-9_]+$/)
    .withMessage('Username can only contain letters, numbers, and underscores'),
  body('email')
    .optional()
    .isEmail()
    .withMessage('Please provide a valid email')
    .normalizeEmail(),
  body('role')
    .optional()
    .isIn(['admin', 'editor', 'viewer'])
    .withMessage('Invalid role specified'),
  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean'),
  body('profile.firstName')
    .optional()
    .isLength({ max: 50 })
    .withMessage('First name cannot exceed 50 characters'),
  body('profile.lastName')
    .optional()
    .isLength({ max: 50 })
    .withMessage('Last name cannot exceed 50 characters'),
  body('profile.bio')
    .optional()
    .isLength({ max: 500 })
    .withMessage('Bio cannot exceed 500 characters')
];

const createUserValidation = [
  body('username')
    .isLength({ min: 3, max: 30 })
    .withMessage('Username must be between 3 and 30 characters')
    .matches(/^[a-zA-Z0-9_]+$/)
    .withMessage('Username can only contain letters, numbers, and underscores'),
  body('email')
    .isEmail()
    .withMessage('Please provide a valid email')
    .normalizeEmail(),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage('Password must contain at least one lowercase letter, one uppercase letter, and one number'),
  body('role')
    .isIn(['admin', 'editor', 'viewer'])
    .withMessage('Invalid role specified'),
  body('profile.firstName')
    .optional()
    .isLength({ max: 50 })
    .withMessage('First name cannot exceed 50 characters'),
  body('profile.lastName')
    .optional()
    .isLength({ max: 50 })
    .withMessage('Last name cannot exceed 50 characters'),
  body('profile.bio')
    .optional()
    .isLength({ max: 500 })
    .withMessage('Bio cannot exceed 500 characters')
];

// @route   GET /api/users
// @desc    Get all users (Admin only)
// @access  Admin
// @query   { page?, limit?, role?, search?, sort? }
router.get('/', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const { page = 1, limit = 10, role, search, sort = '-createdAt' } = req.query;
  
  // Build query
  const query = { isActive: true };
  if (role) query.role = role;
  if (search) {
    query.$or = [
      { username: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
      { 'profile.firstName': { $regex: search, $options: 'i' } },
      { 'profile.lastName': { $regex: search, $options: 'i' } }
    ];
  }

  // Calculate pagination
  const skip = (parseInt(page) - 1) * parseInt(limit);
  
  // Execute query
  const users = await User.find(query)
    .select('-password')
    .sort(sort)
    .skip(skip)
    .limit(parseInt(limit));

  const total = await User.countDocuments(query);

  // Log admin action
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'user_management',
    resource: 'admin',
    details: 'Admin accessed user list',
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    data: {
      users,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    }
  });
}));

// @route   GET /api/users/:id
// @desc    Get user by ID (Admin or own profile)
// @access  Admin or own user
router.get('/:id', authenticateToken, asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Check if user is accessing their own profile or is admin
  if (id !== req.user._id.toString() && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Access denied. You can only view your own profile.'
    });
  }

  const user = await User.findById(id).select('-password');

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  res.json({
    success: true,
    data: { user }
  });
}));

// @route   POST /api/users
// @desc    Create a new user (Admin only)
// @access  Admin
// @body    { username, email, password, role, profile? }
router.post('/', authenticateToken, requireAdmin, createUserValidation, asyncHandler(async (req, res) => {
  // Check validation errors
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array()
    });
  }

  const { username, email, password, role, profile } = req.body;

  // Check if user already exists
  const existingUser = await User.findOne({
    $or: [{ email }, { username }]
  });

  if (existingUser) {
    return res.status(400).json({
      success: false,
      message: 'User with this email or username already exists'
    });
  }

  // Create new user
  const user = new User({
    username,
    email,
    password,
    role,
    profile
  });

  await user.save();

  // Log user creation
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'user_create',
    resource: 'user',
    resourceId: user._id,
    details: `Admin created user: ${username} with role: ${role}`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  // Remove password from response
  const userResponse = user.toObject();
  delete userResponse.password;

  res.status(201).json({
    success: true,
    message: 'User created successfully',
    data: { user: userResponse }
  });
}));

// @route   PUT /api/users/:id
// @desc    Update user (Admin or own profile)
// @access  Admin or own user
// @body    { username?, email?, role?, profile?, isActive? }
router.put('/:id', authenticateToken, updateUserValidation, asyncHandler(async (req, res) => {
  // Check validation errors
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array()
    });
  }

  const { id } = req.params;
  const updateData = req.body;

  // Check if user is updating their own profile or is admin
  if (id !== req.user._id.toString() && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Access denied. You can only update your own profile.'
    });
  }

  // Non-admin users cannot change role or isActive
  if (req.user.role !== 'admin') {
    delete updateData.role;
    delete updateData.isActive;
  }

  // Check if user exists
  const user = await User.findById(id);
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  // Check if trying to change role to admin (only existing admins can do this)
  if (updateData.role === 'admin' && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Only existing admins can assign admin role'
    });
  }

  // Check for duplicate email/username if updating
  if (updateData.email || updateData.username) {
    const query = { _id: { $ne: id } };
    if (updateData.email) query.email = updateData.email;
    if (updateData.username) query.username = updateData.username;

    const existingUser = await User.findOne(query);
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User with this email or username already exists'
      });
    }
  }

  // Update user
  const updatedUser = await User.findByIdAndUpdate(
    id,
    updateData,
    { new: true, runValidators: true }
  ).select('-password');

  // Log user update
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'user_update',
    resource: 'user',
    resourceId: id,
    details: `User updated: ${updatedUser.username}`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: 'User updated successfully',
    data: { user: updatedUser }
  });
}));

// @route   DELETE /api/users/:id
// @desc    Delete user (Admin only)
// @access  Admin
router.delete('/:id', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Prevent admin from deleting themselves
  if (id === req.user._id.toString()) {
    return res.status(400).json({
      success: false,
      message: 'You cannot delete your own account'
    });
  }

  const user = await User.findById(id);
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  // Soft delete user (set isActive to false)
  user.isActive = false;
  await user.save();

  // Log user deletion
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'user_delete',
    resource: 'user',
    resourceId: id,
    details: `Admin deactivated user: ${user.username}`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: 'User deactivated successfully'
  });
}));

// @route   PATCH /api/users/:id/activate
// @desc    Activate deactivated user (Admin only)
// @access  Admin
router.patch('/:id/activate', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const { id } = req.params;

  const user = await User.findById(id);
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  if (user.isActive) {
    return res.status(400).json({
      success: false,
      message: 'User is already active'
    });
  }

  user.isActive = true;
  await user.save();

  // Log user activation
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'user_update',
    resource: 'user',
    resourceId: id,
    details: `Admin activated user: ${user.username}`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: 'User activated successfully'
  });
}));

// @route   GET /api/users/:id/audit-logs
// @desc    Get user audit logs (Admin only)
// @access  Admin
// @query   { page?, limit? }
router.get('/:id/audit-logs', authenticateToken, requireAdmin, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page = 1, limit = 20 } = req.query;

  // Check if user exists
  const user = await User.findById(id);
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  
  const auditLogs = await AuditLog.getUserAuditLogs(id, parseInt(limit), skip);
  const total = await AuditLog.countDocuments({ user: id });

  res.json({
    success: true,
    data: {
      auditLogs,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    }
  });
}));

module.exports = router;
