const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: false // Can be null for anonymous actions
  },
  action: {
    type: String,
    required: true,
    enum: [
      // Authentication actions
      'login', 'logout', 'register', 'password_change', 'password_reset',
      // User management actions
      'user_create', 'user_update', 'user_delete', 'user_role_change', 'user_deactivate',
      // Post actions
      'post_create', 'post_update', 'post_delete', 'post_publish', 'post_archive',
      'post_soft_delete', 'post_restore', 'post_view', 'post_like',
      // Admin actions
      'admin_dashboard_access', 'user_management', 'system_settings_change',
      // Security events
      'unauthorized_access', 'rate_limit_exceeded', 'invalid_token', 'expired_token',
      'suspicious_activity', 'failed_login_attempt'
    ]
  },
  resource: {
    type: String,
    required: true,
    enum: ['user', 'post', 'system', 'auth', 'admin']
  },
  resourceId: {
    type: mongoose.Schema.Types.ObjectId,
    required: false // Can be null for system-wide actions
  },
  details: {
    type: mongoose.Schema.Types.Mixed,
    required: false
  },
  ipAddress: {
    type: String,
    required: true
  },
  userAgent: {
    type: String,
    required: false
  },
  status: {
    type: String,
    enum: ['success', 'failure', 'warning'],
    default: 'success'
  },
  severity: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'low'
  },
  metadata: {
    method: String,
    path: String,
    query: mongoose.Schema.Types.Mixed,
    body: mongoose.Schema.Types.Mixed,
    headers: mongoose.Schema.Types.Mixed
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Indexes for better query performance
auditLogSchema.index({ user: 1 });
auditLogSchema.index({ action: 1 });
auditLogSchema.index({ resource: 1 });
auditLogSchema.index({ resourceId: 1 });
auditLogSchema.index({ status: 1 });
auditLogSchema.index({ severity: 1 });
auditLogSchema.index({ timestamp: -1 });
auditLogSchema.index({ ipAddress: 1 });

// Compound indexes for common queries
auditLogSchema.index({ user: 1, timestamp: -1 });
auditLogSchema.index({ action: 1, timestamp: -1 });
auditLogSchema.index({ resource: 1, resourceId: 1 });

// Static method to log user action
auditLogSchema.statics.logUserAction = function(data) {
  return this.create({
    user: data.userId,
    action: data.action,
    resource: data.resource,
    resourceId: data.resourceId,
    details: data.details,
    ipAddress: data.ipAddress,
    userAgent: data.userAgent,
    status: data.status || 'success',
    severity: data.severity || 'low',
    metadata: data.metadata
  });
};

// Static method to log security event
auditLogSchema.statics.logSecurityEvent = function(data) {
  return this.create({
    user: data.userId,
    action: data.action,
    resource: data.resource,
    resourceId: data.resourceId,
    details: data.details,
    ipAddress: data.ipAddress,
    userAgent: data.userAgent,
    status: 'failure',
    severity: data.severity || 'medium',
    metadata: data.metadata
  });
};

// Static method to get audit logs by user
auditLogSchema.statics.getUserAuditLogs = function(userId, limit = 50, skip = 0) {
  return this.find({ user: userId })
    .sort({ timestamp: -1 })
    .limit(limit)
    .skip(skip)
    .populate('user', 'username email role');
};

// Static method to get audit logs by action
auditLogSchema.statics.getAuditLogsByAction = function(action, limit = 50, skip = 0) {
  return this.find({ action })
    .sort({ timestamp: -1 })
    .limit(limit)
    .skip(skip)
    .populate('user', 'username email role');
};

// Static method to get audit logs by resource
auditLogSchema.statics.getAuditLogsByResource = function(resource, resourceId = null, limit = 50, skip = 0) {
  const query = { resource };
  if (resourceId) {
    query.resourceId = resourceId;
  }
  
  return this.find(query)
    .sort({ timestamp: -1 })
    .limit(limit)
    .skip(skip)
    .populate('user', 'username email role');
};

// Static method to get security events
auditLogSchema.statics.getSecurityEvents = function(severity = null, limit = 50, skip = 0) {
  const query = { status: 'failure' };
  if (severity) {
    query.severity = severity;
  }
  
  return this.find(query)
    .sort({ timestamp: -1 })
    .limit(limit)
    .skip(skip)
    .populate('user', 'username email role');
};

// Static method to get audit statistics
auditLogSchema.statics.getAuditStats = function(startDate = null, endDate = null) {
  const matchStage = {};
  
  if (startDate || endDate) {
    matchStage.timestamp = {};
    if (startDate) matchStage.timestamp.$gte = new Date(startDate);
    if (endDate) matchStage.timestamp.$lte = new Date(endDate);
  }
  
  return this.aggregate([
    { $match: matchStage },
    {
      $group: {
        _id: {
          action: '$action',
          status: '$status',
          severity: '$severity'
        },
        count: { $sum: 1 }
      }
    },
    {
      $group: {
        _id: '$_id.action',
        statuses: {
          $push: {
            status: '$_id.status',
            severity: '$_id.severity',
            count: '$count'
          }
        },
        totalCount: { $sum: '$count' }
      }
    },
    { $sort: { totalCount: -1 } }
  ]);
};

// Static method to clean old audit logs (for data retention)
auditLogSchema.statics.cleanOldLogs = function(daysToKeep = 90) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
  
  return this.deleteMany({ timestamp: { $lt: cutoffDate } });
};

module.exports = mongoose.model('AuditLog', auditLogSchema);
