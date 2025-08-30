const mongoose = require('mongoose');

const postSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Title is required'],
    trim: true,
    minlength: [5, 'Title must be at least 5 characters long'],
    maxlength: [200, 'Title cannot exceed 200 characters']
  },
  content: {
    type: String,
    required: [true, 'Content is required'],
    minlength: [10, 'Content must be at least 10 characters long']
  },
  excerpt: {
    type: String,
    maxlength: [500, 'Excerpt cannot exceed 500 characters']
  },
  author: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  status: {
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft'
  },
  tags: [{
    type: String,
    trim: true,
    maxlength: [30, 'Tag cannot exceed 30 characters']
  }],
  category: {
    type: String,
    trim: true,
    maxlength: [50, 'Category cannot exceed 50 characters']
  },
  featuredImage: {
    type: String
  },
  isPublished: {
    type: Boolean,
    default: false
  },
  publishedAt: {
    type: Date
  },
  viewCount: {
    type: Number,
    default: 0
  },
  likeCount: {
    type: Number,
    default: 0
  },
  commentCount: {
    type: Number,
    default: 0
  },
  // Soft delete fields
  isDeleted: {
    type: Boolean,
    default: false
  },
  deletedAt: {
    type: Date
  },
  deletedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  deletionReason: {
    type: String,
    maxlength: [200, 'Deletion reason cannot exceed 200 characters']
  },
  // SEO fields
  metaTitle: {
    type: String,
    maxlength: [60, 'Meta title cannot exceed 60 characters']
  },
  metaDescription: {
    type: String,
    maxlength: [160, 'Meta description cannot exceed 160 characters']
  },
  slug: {
    type: String,
    unique: true,
    required: true,
    lowercase: true,
    trim: true
  },
  // Access control
  isPublic: {
    type: Boolean,
    default: true
  },
  allowedRoles: [{
    type: String,
    enum: ['admin', 'editor', 'viewer']
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for reading time (estimated)
postSchema.virtual('readingTime').get(function() {
  const wordsPerMinute = 200;
  const wordCount = this.content.split(/\s+/).length;
  return Math.ceil(wordCount / wordsPerMinute);
});

// Virtual for formatted published date
postSchema.virtual('formattedPublishedDate').get(function() {
  if (this.publishedAt) {
    return this.publishedAt.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }
  return null;
});

// Indexes for better query performance
postSchema.index({ title: 'text', content: 'text' });
postSchema.index({ author: 1 });
postSchema.index({ status: 1 });
postSchema.index({ isPublished: 1 });
postSchema.index({ isDeleted: 1 });
postSchema.index({ publishedAt: -1 });
postSchema.index({ slug: 1 });
postSchema.index({ tags: 1 });
postSchema.index({ category: 1 });

// Pre-save middleware to generate slug if not provided
postSchema.pre('save', function(next) {
  if (!this.slug) {
    this.slug = this.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }
  
  // Set publishedAt when status changes to published
  if (this.isModified('status') && this.status === 'published' && !this.publishedAt) {
    this.publishedAt = new Date();
    this.isPublished = true;
  }
  
  // Generate excerpt if not provided
  if (!this.excerpt && this.content) {
    this.excerpt = this.content.substring(0, 150) + (this.content.length > 150 ? '...' : '');
  }
  
  next();
});

// Static method to find published posts
postSchema.statics.findPublished = function() {
  return this.find({
    status: 'published',
    isPublished: true,
    isDeleted: false,
    isPublic: true
  }).populate('author', 'username profile.firstName profile.lastName');
};

// Static method to find posts by author
postSchema.statics.findByAuthor = function(authorId, includeDeleted = false) {
  const query = { author: authorId };
  if (!includeDeleted) {
    query.isDeleted = false;
  }
  return this.find(query).populate('author', 'username profile.firstName profile.lastName');
};

// Static method to find posts by category
postSchema.statics.findByCategory = function(category) {
  return this.find({
    category,
    status: 'published',
    isPublished: true,
    isDeleted: false,
    isPublic: true
  }).populate('author', 'username profile.firstName profile.lastName');
};

// Static method to find posts by tag
postSchema.statics.findByTag = function(tag) {
  return this.find({
    tags: tag,
    status: 'published',
    isPublished: true,
    isDeleted: false,
    isPublic: true
  }).populate('author', 'username profile.firstName profile.lastName');
};

// Static method to search posts
postSchema.statics.search = function(searchTerm) {
  return this.find({
    $text: { $search: searchTerm },
    status: 'published',
    isPublished: true,
    isDeleted: false,
    isPublic: true
  }).populate('author', 'username profile.firstName profile.lastName');
};

// Static method to get post statistics
postSchema.statics.getStats = function() {
  return this.aggregate([
    { $match: { isDeleted: false } },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        totalViews: { $sum: '$viewCount' },
        totalLikes: { $sum: '$likeCount' }
      }
    }
  ]);
};

// Instance method to soft delete post
postSchema.methods.softDelete = function(userId, reason = '') {
  this.isDeleted = true;
  this.deletedAt = new Date();
  this.deletedBy = userId;
  this.deletionReason = reason;
  return this.save();
};

// Instance method to restore soft deleted post
postSchema.methods.restore = function() {
  this.isDeleted = false;
  this.deletedAt = undefined;
  this.deletedBy = undefined;
  this.deletionReason = undefined;
  return this.save();
};

// Instance method to increment view count
postSchema.methods.incrementViewCount = function() {
  this.viewCount += 1;
  return this.save();
};

// Instance method to check if user can edit post
postSchema.methods.canEdit = function(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'editor' && this.author.toString() === user._id.toString()) return true;
  return false;
};

// Instance method to check if user can delete post
postSchema.methods.canDelete = function(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'editor' && this.author.toString() === user._id.toString()) return true;
  return false;
};

module.exports = mongoose.model('Post', postSchema);
