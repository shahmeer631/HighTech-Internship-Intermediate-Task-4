const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const logger = require('../utils/logger');

// Middleware to authenticate JWT token
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      // Log unauthorized access attempt
      await AuditLog.logSecurityEvent({
        action: 'unauthorized_access',
        resource: 'auth',
        details: 'No token provided',
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        severity: 'medium',
        metadata: {
          method: req.method,
          path: req.path,
          headers: req.headers
        }
      });

      return res.status(401).json({
        success: false,
        message: 'Access token required'
      });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Check if user still exists and is active
    const user = await User.findById(decoded.id).select('-password');
    
    if (!user) {
      await AuditLog.logSecurityEvent({
        action: 'invalid_token',
        resource: 'auth',
        details: 'User not found for token',
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        severity: 'high',
        metadata: {
          method: req.method,
          path: req.path,
          token: token.substring(0, 20) + '...'
        }
      });

      return res.status(401).json({
        success: false,
        message: 'Invalid token - user not found'
      });
    }

    if (!user.isActive) {
      await AuditLog.logSecurityEvent({
        action: 'unauthorized_access',
        resource: 'auth',
        details: 'Inactive user attempted access',
        userId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        severity: 'medium',
        metadata: {
          method: req.method,
          path: req.path
        }
      });

      return res.status(401).json({
        success: false,
        message: 'User account is deactivated'
      });
    }

    // Update last login if it's been more than 1 hour
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    if (!user.lastLogin || user.lastLogin < oneHourAgo) {
      user.lastLogin = new Date();
      await user.save();
    }

    // Add user to request object
    req.user = user;
    
    // Log successful authentication
    await AuditLog.logUserAction({
      userId: user._id,
      action: 'login',
      resource: 'auth',
      details: 'Token authentication successful',
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      status: 'success',
      metadata: {
        method: req.method,
        path: req.path
      }
    });

    next();
  } catch (error) {
    let errorMessage = 'Invalid token';
    let severity = 'medium';

    if (error.name === 'TokenExpiredError') {
      errorMessage = 'Token expired';
      severity = 'low';
    } else if (error.name === 'JsonWebTokenError') {
      errorMessage = 'Invalid token format';
      severity = 'high';
    }

    // Log security event
    await AuditLog.logSecurityEvent({
      action: 'invalid_token',
      resource: 'auth',
      details: errorMessage,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity,
      metadata: {
        method: req.method,
        path: req.path,
        error: error.message
      }
    });

    return res.status(401).json({
      success: false,
      message: errorMessage
    });
  }
};

// Middleware to check if user has specific role
const requireRole = (roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }

    // Convert single role to array for consistency
    const requiredRoles = Array.isArray(roles) ? roles : [roles];
    
    if (!requiredRoles.includes(req.user.role)) {
      // Log unauthorized access attempt
      AuditLog.logSecurityEvent({
        userId: req.user._id,
        action: 'unauthorized_access',
        resource: 'auth',
        details: `Role ${req.user.role} attempted to access ${req.method} ${req.path} (required: ${requiredRoles.join(', ')})`,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        severity: 'medium',
        metadata: {
          method: req.method,
          path: req.path,
          userRole: req.user.role,
          requiredRoles
        }
      });

      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions for this action'
      });
    }

    next();
  };
};

// Middleware to check if user has specific permission
const requirePermission = (permission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }

    if (!req.user.hasPermission(permission)) {
      // Log unauthorized access attempt
      AuditLog.logSecurityEvent({
        userId: req.user._id,
        action: 'unauthorized_access',
        resource: 'auth',
        details: `User attempted action requiring permission: ${permission}`,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        severity: 'medium',
        metadata: {
          method: req.method,
          path: req.path,
          userRole: req.user.role,
          requiredPermission: permission
        }
      });

      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions for this action'
      });
    }

    next();
  };
};

// Middleware to check if user is admin
const requireAdmin = requireRole('admin');

// Middleware to check if user is editor or admin
const requireEditor = requireRole(['admin', 'editor']);

// Middleware to check if user is viewer, editor, or admin
const requireViewer = requireRole(['admin', 'editor', 'viewer']);

// Optional authentication middleware (doesn't fail if no token)
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('-password');
      
      if (user && user.isActive) {
        req.user = user;
      }
    }
    
    next();
  } catch (error) {
    // Don't fail, just continue without user
    next();
  }
};

module.exports = {
  authenticateToken,
  requireRole,
  requirePermission,
  requireAdmin,
  requireEditor,
  requireViewer,
  optionalAuth
};
