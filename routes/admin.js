const express = require('express');
const { query, validationResult } = require('express-validator');

const User = require('../models/User');
const Post = require('../models/Post');
const AuditLog = require('../models/AuditLog');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

// All admin routes require admin role
router.use(authenticateToken, requireAdmin);

// @route   GET /api/admin/dashboard
// @desc    Get admin dashboard overview (Admin only)
// @access  Admin
router.get('/dashboard', asyncHandler(async (req, res) => {
  // Get user statistics
  const userStats = await User.getUserCountByRole();
  
  // Get post statistics
  const postStats = await Post.getStats();
  
  // Get recent audit logs
  const recentAuditLogs = await AuditLog.find()
    .sort({ timestamp: -1 })
    .limit(10)
    .populate('user', 'username email role');
  
  // Get recent security events
  const recentSecurityEvents = await AuditLog.getSecurityEvents(null, 10, 0);
  
  // Get system overview
  const totalUsers = await User.countDocuments({ isActive: true });
  const totalPosts = await Post.countDocuments({ isDeleted: false });
  const totalPublishedPosts = await Post.countDocuments({
    status: 'published',
    isPublished: true,
    isDeleted: false
  });
  const totalDraftPosts = await Post.countDocuments({
    status: 'draft',
    isDeleted: false
  });

  // Log admin dashboard access
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'admin_dashboard_access',
    resource: 'admin',
    details: 'Admin accessed dashboard',
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    data: {
      overview: {
        totalUsers,
        totalPosts,
        totalPublishedPosts,
        totalDraftPosts
      },
      userStats,
      postStats,
      recentAuditLogs,
      recentSecurityEvents
    }
  });
}));

// @route   GET /api/admin/users/overview
// @desc    Get users overview with statistics (Admin only)
// @access  Admin
router.get('/users/overview', asyncHandler(async (req, res) => {
  const { days = 30 } = req.query;
  
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - parseInt(days));

  // Get user count by role
  const userCountByRole = await User.getUserCountByRole();
  
  // Get recent user registrations
  const recentRegistrations = await User.find({
    createdAt: { $gte: startDate },
    isActive: true
  })
    .select('username email role createdAt lastLogin')
    .sort({ createdAt: -1 })
    .limit(10);

  // Get user activity statistics
  const activeUsers = await User.countDocuments({
    lastLogin: { $gte: startDate },
    isActive: true
  });

  const inactiveUsers = await User.countDocuments({
    $or: [
      { lastLogin: { $lt: startDate } },
      { lastLogin: { $exists: false } }
    ],
    isActive: true
  });

  res.json({
    success: true,
    data: {
      userCountByRole,
      recentRegistrations,
      activityStats: {
        activeUsers,
        inactiveUsers,
        period: `${days} days`
      }
    }
  });
}));

// @route   GET /api/admin/posts/overview
// @desc    Get posts overview with statistics (Admin only)
// @access  Admin
router.get('/posts/overview', asyncHandler(async (req, res) => {
  const { days = 30 } = req.query;
  
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - parseInt(days));

  // Get post statistics
  const postStats = await Post.getStats();
  
  // Get recent posts
  const recentPosts = await Post.find({
    createdAt: { $gte: startDate },
    isDeleted: false
  })
    .populate('author', 'username email role')
    .sort({ createdAt: -1 })
    .limit(10);

  // Get posts by status in the period
  const postsByStatus = await Post.aggregate([
    {
      $match: {
        createdAt: { $gte: startDate },
        isDeleted: false
      }
    },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 }
      }
    }
  ]);

  // Get top viewed posts
  const topViewedPosts = await Post.find({
    isDeleted: false,
    viewCount: { $gt: 0 }
  })
    .populate('author', 'username')
    .sort({ viewCount: -1 })
    .limit(5);

  res.json({
    success: true,
    data: {
      postStats,
      recentPosts,
      postsByStatus,
      topViewedPosts,
      period: `${days} days`
    }
  });
}));

// @route   GET /api/admin/audit-logs
// @desc    Get audit logs with filtering (Admin only)
// @access  Admin
router.get('/audit-logs', asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 20,
    action,
    resource,
    status,
    severity,
    userId,
    startDate,
    endDate
  } = req.query;

  // Build query
  const query = {};
  if (action) query.action = action;
  if (resource) query.resource = resource;
  if (status) query.status = status;
  if (severity) query.severity = severity;
  if (userId) query.user = userId;
  
  if (startDate || endDate) {
    query.timestamp = {};
    if (startDate) query.timestamp.$gte = new Date(startDate);
    if (endDate) query.timestamp.$lte = new Date(endDate);
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  
  const auditLogs = await AuditLog.find(query)
    .populate('user', 'username email role')
    .sort({ timestamp: -1 })
    .skip(skip)
    .limit(parseInt(limit));

  const total = await AuditLog.countDocuments(query);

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

// @route   GET /api/admin/security-events
// @desc    Get security events with filtering (Admin only)
// @access  Admin
router.get('/security-events', asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 20,
    severity,
    action,
    startDate,
    endDate
  } = req.query;

  // Build query for security events (failed actions)
  const query = { status: 'failure' };
  if (severity) query.severity = severity;
  if (action) query.action = action;
  
  if (startDate || endDate) {
    query.timestamp = {};
    if (startDate) query.timestamp.$gte = new Date(startDate);
    if (endDate) query.timestamp.$lte = new Date(endDate);
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  
  const securityEvents = await AuditLog.find(query)
    .populate('user', 'username email role')
    .sort({ timestamp: -1 })
    .skip(skip)
    .limit(parseInt(limit));

  const total = await AuditLog.countDocuments(query);

  res.json({
    success: true,
    data: {
      securityEvents,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    }
  });
}));

// @route   GET /api/admin/audit-stats
// @desc    Get audit statistics (Admin only)
// @access  Admin
router.get('/audit-stats', asyncHandler(async (req, res) => {
  const { startDate, endDate } = req.query;

  const auditStats = await AuditLog.getAuditStats(startDate, endDate);

  // Get security event statistics
  const securityStats = await AuditLog.aggregate([
    {
      $match: {
        status: 'failure',
        ...(startDate || endDate ? {
          timestamp: {
            ...(startDate && { $gte: new Date(startDate) }),
            ...(endDate && { $lte: new Date(endDate) })
          }
        } : {})
      }
    },
    {
      $group: {
        _id: '$severity',
        count: { $sum: 1 }
      }
    },
    { $sort: { _id: 1 } }
  ]);

  // Get top actions
  const topActions = await AuditLog.aggregate([
    {
      $match: {
        ...(startDate || endDate ? {
          timestamp: {
            ...(startDate && { $gte: new Date(startDate) }),
            ...(endDate && { $lte: new Date(endDate) })
          }
        } : {})
      }
    },
    {
      $group: {
        _id: '$action',
        count: { $sum: 1 }
      }
    },
    { $sort: { count: -1 } },
    { $limit: 10 }
  ]);

  res.json({
    success: true,
    data: {
      auditStats,
      securityStats,
      topActions,
      period: startDate && endDate ? `${startDate} to ${endDate}` : 'All time'
    }
  });
}));

// @route   POST /api/admin/audit-logs/cleanup
// @desc    Clean up old audit logs (Admin only)
// @access  Admin
router.post('/audit-logs/cleanup', asyncHandler(async (req, res) => {
  const { daysToKeep = 90 } = req.body;

  if (daysToKeep < 30) {
    return res.status(400).json({
      success: false,
      message: 'Days to keep must be at least 30'
    });
  }

  const result = await AuditLog.cleanOldLogs(daysToKeep);

  // Log cleanup action
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'system_settings_change',
    resource: 'admin',
    details: `Admin cleaned up audit logs older than ${daysToKeep} days`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: `Cleaned up audit logs older than ${daysToKeep} days`,
    data: {
      deletedCount: result.deletedCount
    }
  });
}));

// @route   GET /api/admin/system-health
// @desc    Get system health information (Admin only)
// @access  Admin
router.get('/system-health', asyncHandler(async (req, res) => {
  // Get database connection status
  const dbStatus = {
    connected: true,
    collections: {
      users: await User.countDocuments(),
      posts: await Post.countDocuments(),
      auditLogs: await AuditLog.countDocuments()
    }
  };

  // Get memory usage
  const memoryUsage = process.memoryUsage();
  
  // Get uptime
  const uptime = process.uptime();
  
  // Get environment info
  const environment = {
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    env: process.env.NODE_ENV || 'development'
  };

  res.json({
    success: true,
    data: {
      dbStatus,
      memoryUsage: {
        rss: Math.round(memoryUsage.rss / 1024 / 1024) + ' MB',
        heapTotal: Math.round(memoryUsage.heapTotal / 1024 / 1024) + ' MB',
        heapUsed: Math.round(memoryUsage.heapUsed / 1024 / 1024) + ' MB',
        external: Math.round(memoryUsage.external / 1024 / 1024) + ' MB'
      },
      uptime: {
        seconds: Math.round(uptime),
        formatted: formatUptime(uptime)
      },
      environment
    }
  });
}));

// Helper function to format uptime
function formatUptime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  let result = '';
  if (days > 0) result += `${days}d `;
  if (hours > 0) result += `${hours}h `;
  if (minutes > 0) result += `${minutes}m `;
  result += `${secs}s`;

  return result;
}

module.exports = router;
