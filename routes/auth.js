const express = require('express');
const { body, validationResult } = require('express-validator');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

const router = express.Router();

// Validation rules
const registerValidation = [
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
    .optional()
    .isIn(['admin', 'editor', 'viewer'])
    .withMessage('Invalid role specified')
];

const loginValidation = [
  body('email')
    .isEmail()
    .withMessage('Please provide a valid email')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
];

const changePasswordValidation = [
  body('currentPassword')
    .notEmpty()
    .withMessage('Current password is required'),
  body('newPassword')
    .isLength({ min: 6 })
    .withMessage('New password must be at least 6 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage('New password must contain at least one lowercase letter, one uppercase letter, and one number')
];

// @route   POST /api/auth/register
// @desc    Register a new user
// @access  Public (or Admin only for admin roles)
// @body    { username, email, password, role?, profile? }
router.post('/register', registerValidation, asyncHandler(async (req, res) => {
  // Check validation errors
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array()
    });
  }

  const { username, email, password, role = 'viewer', profile } = req.body;

  // Check if admin role is being created (only existing admins can create admin users)
  if (role === 'admin') {
    const authHeader = req.headers['authorization'];
    if (!authHeader) {
      return res.status(403).json({
        success: false,
        message: 'Admin role can only be assigned by existing admins'
      });
    }

    try {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const adminUser = await User.findById(decoded.id);
      
      if (!adminUser || adminUser.role !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Admin role can only be assigned by existing admins'
        });
      }
    } catch (error) {
      return res.status(403).json({
        success: false,
        message: 'Admin role can only be assigned by existing admins'
      });
    }
  }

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

  // Generate JWT token
  const token = user.generateAuthToken();

  // Log user registration
  await AuditLog.logUserAction({
    userId: user._id,
    action: 'register',
    resource: 'auth',
    details: 'User registered successfully',
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  // Remove password from response
  const userResponse = user.toObject();
  delete userResponse.password;

  res.status(201).json({
    success: true,
    message: 'User registered successfully',
    data: {
      user: userResponse,
      token
    }
  });
}));

// @route   POST /api/auth/login
// @desc    Authenticate user & get token
// @access  Public
// @body    { email, password }
router.post('/login', loginValidation, asyncHandler(async (req, res) => {
  // Check validation errors
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array()
    });
  }

  const { email, password } = req.body;

  // Find user by email and include password for comparison
  const user = await User.findOne({ email }).select('+password');

  if (!user) {
    // Log failed login attempt
    await AuditLog.logSecurityEvent({
      action: 'failed_login_attempt',
      resource: 'auth',
      details: 'Login attempt with non-existent email',
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'low',
      metadata: {
        email,
        method: req.method,
        path: req.path
      }
    });

    return res.status(401).json({
      success: false,
      message: 'Invalid credentials'
    });
  }

  // Check if user is active
  if (!user.isActive) {
    await AuditLog.logSecurityEvent({
      userId: user._id,
      action: 'failed_login_attempt',
      resource: 'auth',
      details: 'Login attempt with deactivated account',
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'medium'
    });

    return res.status(401).json({
      success: false,
      message: 'Account is deactivated. Please contact administrator.'
    });
  }

  // Check password
  const isPasswordValid = await user.comparePassword(password);

  if (!isPasswordValid) {
    // Log failed login attempt
    await AuditLog.logSecurityEvent({
      userId: user._id,
      action: 'failed_login_attempt',
      resource: 'auth',
      details: 'Login attempt with incorrect password',
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'medium'
    });

    return res.status(401).json({
      success: false,
      message: 'Invalid credentials'
    });
  }

  // Update last login
  user.lastLogin = new Date();
  await user.save();

  // Generate JWT token
  const token = user.generateAuthToken();

  // Log successful login
  await AuditLog.logUserAction({
    userId: user._id,
    action: 'login',
    resource: 'auth',
    details: 'User logged in successfully',
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  // Remove password from response
  const userResponse = user.toObject();
  delete userResponse.password;

  res.json({
    success: true,
    message: 'Login successful',
    data: {
      user: userResponse,
      token
    }
  });
}));

// @route   POST /api/auth/logout
// @desc    Logout user (invalidate token on client side)
// @access  Private
router.post('/logout', authenticateToken, asyncHandler(async (req, res) => {
  // Log logout action
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'logout',
    resource: 'auth',
    details: 'User logged out',
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: 'Logout successful'
  });
}));

// @route   POST /api/auth/change-password
// @desc    Change user password
// @access  Private
// @body    { currentPassword, newPassword }
router.post('/change-password', authenticateToken, changePasswordValidation, asyncHandler(async (req, res) => {
  // Check validation errors
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array()
    });
  }

  const { currentPassword, newPassword } = req.body;

  // Get user with password for comparison
  const user = await User.findById(req.user._id).select('+password');

  // Verify current password
  const isCurrentPasswordValid = await user.comparePassword(currentPassword);

  if (!isCurrentPasswordValid) {
    return res.status(400).json({
      success: false,
      message: 'Current password is incorrect'
    });
  }

  // Check if new password is same as current
  if (currentPassword === newPassword) {
    return res.status(400).json({
      success: false,
      message: 'New password must be different from current password'
    });
  }

  // Update password
  user.password = newPassword;
  await user.save();

  // Log password change
  await AuditLog.logUserAction({
    userId: user._id,
    action: 'password_change',
    resource: 'auth',
    details: 'Password changed successfully',
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: 'Password changed successfully'
  });
}));

// @route   GET /api/auth/me
// @desc    Get current user profile
// @access  Private
router.get('/me', authenticateToken, asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      user: req.user
    }
  });
}));

// @route   POST /api/auth/refresh-token
// @desc    Refresh JWT token
// @access  Private
router.post('/refresh-token', authenticateToken, asyncHandler(async (req, res) => {
  // Generate new token
  const token = req.user.generateAuthToken();

  res.json({
    success: true,
    message: 'Token refreshed successfully',
    data: {
      token
    }
  });
}));

module.exports = router;
