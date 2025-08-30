const express = require('express');
const { body, validationResult, query } = require('express-validator');

const Post = require('../models/Post');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { authenticateToken, requireEditor, requireViewer, optionalAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

// Validation rules
const createPostValidation = [
  body('title')
    .isLength({ min: 5, max: 200 })
    .withMessage('Title must be between 5 and 200 characters'),
  body('content')
    .isLength({ min: 10 })
    .withMessage('Content must be at least 10 characters long'),
  body('excerpt')
    .optional()
    .isLength({ max: 500 })
    .withMessage('Excerpt cannot exceed 500 characters'),
  body('tags')
    .optional()
    .isArray()
    .withMessage('Tags must be an array'),
  body('tags.*')
    .optional()
    .isLength({ max: 30 })
    .withMessage('Each tag cannot exceed 30 characters'),
  body('category')
    .optional()
    .isLength({ max: 50 })
    .withMessage('Category cannot exceed 50 characters'),
  body('status')
    .optional()
    .isIn(['draft', 'published', 'archived'])
    .withMessage('Invalid status specified'),
  body('isPublic')
    .optional()
    .isBoolean()
    .withMessage('isPublic must be a boolean'),
  body('allowedRoles')
    .optional()
    .isArray()
    .withMessage('Allowed roles must be an array'),
  body('allowedRoles.*')
    .optional()
    .isIn(['admin', 'editor', 'viewer'])
    .withMessage('Invalid role in allowed roles'),
  body('metaTitle')
    .optional()
    .isLength({ max: 60 })
    .withMessage('Meta title cannot exceed 60 characters'),
  body('metaDescription')
    .optional()
    .isLength({ max: 160 })
    .withMessage('Meta description cannot exceed 160 characters')
];

const updatePostValidation = [
  body('title')
    .optional()
    .isLength({ min: 5, max: 200 })
    .withMessage('Title must be between 5 and 200 characters'),
  body('content')
    .optional()
    .isLength({ min: 10 })
    .withMessage('Content must be at least 10 characters long'),
  body('excerpt')
    .optional()
    .isLength({ max: 500 })
    .withMessage('Excerpt cannot exceed 500 characters'),
  body('tags')
    .optional()
    .isArray()
    .withMessage('Tags must be an array'),
  body('tags.*')
    .optional()
    .isLength({ max: 30 })
    .withMessage('Each tag cannot exceed 30 characters'),
  body('category')
    .optional()
    .isLength({ max: 50 })
    .withMessage('Category cannot exceed 50 characters'),
  body('status')
    .optional()
    .isIn(['draft', 'published', 'archived'])
    .withMessage('Invalid status specified'),
  body('isPublic')
    .optional()
    .isBoolean()
    .withMessage('isPublic must be a boolean'),
  body('allowedRoles')
    .optional()
    .isArray()
    .withMessage('Allowed roles must be an array'),
  body('allowedRoles.*')
    .optional()
    .isIn(['admin', 'editor', 'viewer'])
    .withMessage('Invalid role in allowed roles'),
  body('metaTitle')
    .optional()
    .isLength({ max: 60 })
    .withMessage('Meta title cannot exceed 60 characters'),
  body('metaDescription')
    .optional()
    .isLength({ max: 160 })
    .withMessage('Meta description cannot exceed 160 characters')
];

// @route   GET /api/posts
// @desc    Get all published posts (Public)
// @access  Public
// @query   { page?, limit?, category?, tag?, search?, sort? }
router.get('/', optionalAuth, asyncHandler(async (req, res) => {
  const { page = 1, limit = 10, category, tag, search, sort = '-publishedAt' } = req.query;
  
  // Build query for published posts
  const query = {
    status: 'published',
    isPublished: true,
    isDeleted: false,
    isPublic: true
  };

  // Add category filter
  if (category) query.category = category;
  
  // Add tag filter
  if (tag) query.tags = tag;
  
  // Add search filter
  if (search) {
    query.$text = { $search: search };
  }

  // Calculate pagination
  const skip = (parseInt(page) - 1) * parseInt(limit);
  
  // Execute query
  const posts = await Post.find(query)
    .populate('author', 'username profile.firstName profile.lastName')
    .sort(sort)
    .skip(skip)
    .limit(parseInt(limit));

  const total = await Post.countDocuments(query);

  // Log post view if user is authenticated
  if (req.user) {
    await AuditLog.logUserAction({
      userId: req.user._id,
      action: 'post_view',
      resource: 'post',
      details: 'User viewed posts list',
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      status: 'success'
    });
  }

  res.json({
    success: true,
    data: {
      posts,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    }
  });
}));

// @route   GET /api/posts/my-posts
// @desc    Get current user's posts (Editor/Admin)
// @access  Editor/Admin
// @query   { page?, limit?, status?, includeDeleted? }
router.get('/my-posts', authenticateToken, requireEditor, asyncHandler(async (req, res) => {
  const { page = 1, limit = 10, status, includeDeleted = false } = req.query;
  
  // Build query for user's posts
  const query = { author: req.user._id };
  if (status) query.status = status;
  if (!includeDeleted) query.isDeleted = false;

  // Calculate pagination
  const skip = (parseInt(page) - 1) * parseInt(limit);
  
  // Execute query
  const posts = await Post.find(query)
    .populate('author', 'username profile.firstName profile.lastName')
    .sort('-createdAt')
    .skip(skip)
    .limit(parseInt(limit));

  const total = await Post.countDocuments(query);

  res.json({
    success: true,
    data: {
      posts,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    }
  });
}));

// @route   GET /api/posts/:id
// @desc    Get post by ID (Public for published, Author/Admin for others)
// @access  Public for published posts, Author/Admin for others
router.get('/:id', optionalAuth, asyncHandler(async (req, res) => {
  const { id } = req.params;

  const post = await Post.findById(id)
    .populate('author', 'username profile.firstName profile.lastName')
    .populate('deletedBy', 'username');

  if (!post) {
    return res.status(404).json({
      success: false,
      message: 'Post not found'
    });
  }

  // Check access permissions
  if (post.isDeleted) {
    if (!req.user || (req.user.role !== 'admin' && req.user._id.toString() !== post.author._id.toString())) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }
  } else if (post.status !== 'published' || !post.isPublic) {
    if (!req.user || (req.user.role !== 'admin' && req.user._id.toString() !== post.author._id.toString())) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. This post is not publicly available.'
      });
    }
  }

  // Increment view count for published posts
  if (post.status === 'published' && post.isPublished && !post.isDeleted) {
    await post.incrementViewCount();
  }

  // Log post view if user is authenticated
  if (req.user) {
    await AuditLog.logUserAction({
      userId: req.user._id,
      action: 'post_view',
      resource: 'post',
      resourceId: post._id,
      details: `User viewed post: ${post.title}`,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      status: 'success'
    });
  }

  res.json({
    success: true,
    data: { post }
  });
}));

// @route   POST /api/posts
// @desc    Create a new post (Editor/Admin)
// @access  Editor/Admin
// @body    { title, content, excerpt?, tags?, category?, status?, isPublic?, allowedRoles?, metaTitle?, metaDescription? }
router.post('/', authenticateToken, requireEditor, createPostValidation, asyncHandler(async (req, res) => {
  // Check validation errors
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array()
    });
  }

  const postData = {
    ...req.body,
    author: req.user._id
  };

  // Create new post
  const post = new Post(postData);
  await post.save();

  // Populate author for response
  await post.populate('author', 'username profile.firstName profile.lastName');

  // Log post creation
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'post_create',
    resource: 'post',
    resourceId: post._id,
    details: `User created post: ${post.title}`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.status(201).json({
    success: true,
    message: 'Post created successfully',
    data: { post }
  });
}));

// @route   PUT /api/posts/:id
// @desc    Update post (Author/Admin)
// @access  Author/Admin
// @body    { title?, content?, excerpt?, tags?, category?, status?, isPublic?, allowedRoles?, metaTitle?, metaDescription? }
router.put('/:id', authenticateToken, updatePostValidation, asyncHandler(async (req, res) => {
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

  const post = await Post.findById(id);
  if (!post) {
    return res.status(404).json({
      success: false,
      message: 'Post not found'
    });
  }

  // Check if user can edit this post
  if (!post.canEdit(req.user)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. You can only edit your own posts.'
    });
  }

  // Update post
  const updatedPost = await Post.findByIdAndUpdate(
    id,
    updateData,
    { new: true, runValidators: true }
  ).populate('author', 'username profile.firstName profile.lastName');

  // Log post update
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'post_update',
    resource: 'post',
    resourceId: id,
    details: `User updated post: ${updatedPost.title}`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: 'Post updated successfully',
    data: { post: updatedPost }
  });
}));

// @route   DELETE /api/posts/:id
// @desc    Soft delete post (Author/Admin)
// @access  Author/Admin
// @body    { reason? }
router.delete('/:id', authenticateToken, requireEditor, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;

  const post = await Post.findById(id);
  if (!post) {
    return res.status(404).json({
      success: false,
      message: 'Post not found'
    });
  }

  // Check if user can delete this post
  if (!post.canDelete(req.user)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. You can only delete your own posts.'
    });
  }

  // Soft delete post
  await post.softDelete(req.user._id, reason);

  // Log post deletion
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'post_soft_delete',
    resource: 'post',
    resourceId: id,
    details: `User soft deleted post: ${post.title}`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: 'Post deleted successfully'
  });
}));

// @route   PATCH /api/posts/:id/restore
// @desc    Restore soft deleted post (Author/Admin)
// @access  Author/Admin
router.patch('/:id/restore', authenticateToken, requireEditor, asyncHandler(async (req, res) => {
  const { id } = req.params;

  const post = await Post.findById(id);
  if (!post) {
    return res.status(404).json({
      success: false,
      message: 'Post not found'
    });
  }

  if (!post.isDeleted) {
    return res.status(400).json({
      success: false,
      message: 'Post is not deleted'
    });
  }

  // Check if user can restore this post
  if (!post.canEdit(req.user)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. You can only restore your own posts.'
    });
  }

  // Restore post
  await post.restore();

  // Log post restoration
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'post_restore',
    resource: 'post',
    resourceId: id,
    details: `User restored post: ${post.title}`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: 'Post restored successfully'
  });
}));

// @route   PATCH /api/posts/:id/publish
// @desc    Publish draft post (Author/Admin)
// @access  Author/Admin
router.patch('/:id/publish', authenticateToken, requireEditor, asyncHandler(async (req, res) => {
  const { id } = req.params;

  const post = await Post.findById(id);
  if (!post) {
    return res.status(404).json({
      success: false,
      message: 'Post not found'
    });
  }

  // Check if user can edit this post
  if (!post.canEdit(req.user)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. You can only publish your own posts.'
    });
  }

  if (post.status === 'published') {
    return res.status(400).json({
      success: false,
      message: 'Post is already published'
    });
  }

  // Publish post
  post.status = 'published';
  post.isPublished = true;
  post.publishedAt = new Date();
  await post.save();

  // Log post publication
  await AuditLog.logUserAction({
    userId: req.user._id,
    action: 'post_publish',
    resource: 'post',
    resourceId: id,
    details: `User published post: ${post.title}`,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    status: 'success'
  });

  res.json({
    success: true,
    message: 'Post published successfully'
  });
}));

// @route   GET /api/posts/categories/list
// @desc    Get list of all post categories (Public)
// @access  Public
router.get('/categories/list', asyncHandler(async (req, res) => {
  const categories = await Post.distinct('category', {
    status: 'published',
    isPublished: true,
    isDeleted: false,
    isPublic: true,
    category: { $exists: true, $ne: null, $ne: '' }
  });

  res.json({
    success: true,
    data: { categories }
  });
}));

// @route   GET /api/posts/tags/list
// @desc    Get list of all post tags (Public)
// @access  Public
router.get('/tags/list', asyncHandler(async (req, res) => {
  const tags = await Post.distinct('tags', {
    status: 'published',
    isPublished: true,
    isDeleted: false,
    isPublic: true,
    tags: { $exists: true, $ne: [] }
  });

  res.json({
    success: true,
    data: { tags }
  });
}));

module.exports = router;
