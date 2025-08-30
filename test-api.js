#!/usr/bin/env node

/**
 * Simple API Test Script for Blog API with RBAC
 * This script demonstrates the basic functionality of the API
 * Run with: node test-api.js
 */

const axios = require('axios');

// Configuration
const BASE_URL = 'http://localhost:3000';
const API_URL = `${BASE_URL}/api`;

// Test data
const testUsers = {
  admin: {
    username: 'admin_user',
    email: 'admin@example.com',
    password: 'AdminPass123',
    role: 'admin'
  },
  editor: {
    username: 'editor_user',
    email: 'editor@example.com',
    password: 'EditorPass123',
    role: 'editor'
  },
  viewer: {
    username: 'viewer_user',
    email: 'viewer@example.com',
    password: 'ViewerPass123',
    role: 'viewer'
  }
};

const testPost = {
  title: 'Test Blog Post',
  content: 'This is a test blog post content for testing the API functionality.',
  excerpt: 'A test post for API testing',
  tags: ['test', 'api', 'blog'],
  category: 'Testing',
  status: 'draft'
};

// Utility functions
const log = (message, type = 'info') => {
  const timestamp = new Date().toISOString();
  const colors = {
    info: '\x1b[36m',    // Cyan
    success: '\x1b[32m', // Green
    error: '\x1b[31m',   // Red
    warning: '\x1b[33m'  // Yellow
  };
  const reset = '\x1b[0m';
  console.log(`${colors[type]}${timestamp} [${type.toUpperCase()}]${reset} ${message}`);
};

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Test functions
async function testHealthCheck() {
  try {
    log('Testing health check endpoint...', 'info');
    const response = await axios.get(`${BASE_URL}/health`);
    log(`Health check passed: ${response.data.status}`, 'success');
    return true;
  } catch (error) {
    log(`Health check failed: ${error.message}`, 'error');
    return false;
  }
}

async function testUserRegistration(userData) {
  try {
    log(`Registering user: ${userData.username}`, 'info');
    const response = await axios.post(`${API_URL}/auth/register`, userData);
    log(`User ${userData.username} registered successfully`, 'success');
    return response.data.data.token;
  } catch (error) {
    if (error.response?.status === 400 && error.response.data.message.includes('already exists')) {
      log(`User ${userData.username} already exists, proceeding with login`, 'warning');
      return await testUserLogin(userData);
    }
    log(`User registration failed: ${error.response?.data?.message || error.message}`, 'error');
    return null;
  }
}

async function testUserLogin(userData) {
  try {
    log(`Logging in user: ${userData.username}`, 'info');
    const response = await axios.post(`${API_URL}/auth/login`, {
      email: userData.email,
      password: userData.password
    });
    log(`User ${userData.username} logged in successfully`, 'success');
    return response.data.data.token;
  } catch (error) {
    log(`User login failed: ${error.response?.data?.message || error.message}`, 'error');
    return null;
  }
}

async function testGetUserProfile(token, username) {
  try {
    log(`Getting profile for user: ${username}`, 'info');
    const response = await axios.get(`${API_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    log(`Profile retrieved for ${username}: ${response.data.data.user.role}`, 'success');
    return response.data.data.user;
  } catch (error) {
    log(`Get profile failed: ${error.response?.data?.message || error.message}`, 'error');
    return null;
  }
}

async function testCreatePost(token, postData) {
  try {
    log('Creating test blog post...', 'info');
    const response = await axios.post(`${API_URL}/posts`, postData, {
      headers: { Authorization: `Bearer ${token}` }
    });
    log(`Post created successfully: ${response.data.data.post.title}`, 'success');
    return response.data.data.post._id;
  } catch (error) {
    log(`Post creation failed: ${error.response?.data?.message || error.message}`, 'error');
    return null;
  }
}

async function testGetPosts(token = null) {
  try {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    log('Getting published posts...', 'info');
    const response = await axios.get(`${API_URL}/posts`, { headers });
    log(`Retrieved ${response.data.data.posts.length} posts`, 'success');
    return response.data.data.posts;
  } catch (error) {
    log(`Get posts failed: ${error.response?.data?.message || error.message}`, 'error');
    return [];
  }
}

async function testGetMyPosts(token) {
  try {
    log('Getting user\'s posts...', 'info');
    const response = await axios.get(`${API_URL}/posts/my-posts`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    log(`Retrieved ${response.data.data.posts.length} user posts`, 'success');
    return response.data.data.posts;
  } catch (error) {
    log(`Get my posts failed: ${error.response?.data?.message || error.message}`, 'error');
    return [];
  }
}

async function testUpdatePost(token, postId, updateData) {
  try {
    log('Updating test post...', 'info');
    const response = await axios.put(`${API_URL}/posts/${postId}`, updateData, {
      headers: { Authorization: `Bearer ${token}` }
    });
    log(`Post updated successfully: ${response.data.data.post.title}`, 'success');
    return true;
  } catch (error) {
    log(`Post update failed: ${error.response?.data?.message || error.message}`, 'error');
    return false;
  }
}

async function testPublishPost(token, postId) {
  try {
    log('Publishing test post...', 'info');
    const response = await axios.patch(`${API_URL}/posts/${postId}/publish`, {}, {
      headers: { Authorization: `Bearer ${token}` }
    });
    log('Post published successfully', 'success');
    return true;
  } catch (error) {
    log(`Post publish failed: ${error.response?.data?.message || error.message}`, 'error');
    return false;
  }
}

async function testSoftDeletePost(token, postId) {
  try {
    log('Soft deleting test post...', 'info');
    const response = await axios.delete(`${API_URL}/posts/${postId}`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { reason: 'Test deletion' }
    });
    log('Post soft deleted successfully', 'success');
    return true;
  } catch (error) {
    log(`Post soft delete failed: ${error.response?.data?.message || error.message}`, 'error');
    return false;
  }
}

async function testRestorePost(token, postId) {
  try {
    log('Restoring test post...', 'info');
    const response = await axios.patch(`${API_URL}/posts/${postId}/restore`, {}, {
      headers: { Authorization: `Bearer ${token}` }
    });
    log('Post restored successfully', 'success');
    return true;
  } catch (error) {
    log(`Post restore failed: ${error.response?.data?.message || error.message}`, 'error');
    return false;
  }
}

async function testAdminDashboard(token) {
  try {
    log('Testing admin dashboard...', 'info');
    const response = await axios.get(`${API_URL}/admin/dashboard`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    log('Admin dashboard accessed successfully', 'success');
    log(`Dashboard data: ${response.data.data.overview.totalUsers} users, ${response.data.data.overview.totalPosts} posts`, 'info');
    return true;
  } catch (error) {
    log(`Admin dashboard access failed: ${error.response?.data?.message || error.message}`, 'error');
    return false;
  }
}

async function testGetAllUsers(token) {
  try {
    log('Testing get all users (admin only)...', 'info');
    const response = await axios.get(`${API_URL}/users`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    log(`Retrieved ${response.data.data.users.length} users`, 'success');
    return response.data.data.users;
  } catch (error) {
    log(`Get all users failed: ${error.response?.data?.message || error.message}`, 'error');
    return [];
  }
}

async function testRoleBasedAccess() {
  log('Testing Role-Based Access Control...', 'info');
  
  // Test viewer access (should be limited)
  const viewerToken = await testUserRegistration(testUsers.viewer);
  if (viewerToken) {
    await testGetUserProfile(viewerToken, testUsers.viewer.username);
    await testGetPosts(viewerToken);
    
    // Viewer should not be able to create posts
    try {
      await testCreatePost(viewerToken, testPost);
      log('ERROR: Viewer was able to create a post (should not happen)', 'error');
    } catch (error) {
      if (error.response?.status === 403) {
        log('✓ Viewer correctly denied access to create posts', 'success');
      } else {
        log(`Unexpected error for viewer: ${error.message}`, 'error');
      }
    }
  }
  
  // Test editor access
  const editorToken = await testUserRegistration(testUsers.editor);
  if (editorToken) {
    await testGetUserProfile(editorToken, testUsers.editor.username);
    await testGetPosts(editorToken);
    await testGetMyPosts(editorToken);
    
    // Editor should be able to create posts
    const postId = await testCreatePost(editorToken, testPost);
    if (postId) {
      await testUpdatePost(editorToken, postId, { title: 'Updated Test Post' });
      await testPublishPost(editorToken, postId);
      await testSoftDeletePost(editorToken, postId);
      await testRestorePost(editorToken, postId);
    }
  }
  
  // Test admin access
  const adminToken = await testUserRegistration(testUsers.admin);
  if (adminToken) {
    await testGetUserProfile(adminToken, testUsers.admin.username);
    await testGetPosts(adminToken);
    await testGetMyPosts(adminToken);
    
    // Admin should have full access
    await testAdminDashboard(adminToken);
    await testGetAllUsers(adminToken);
    
    // Admin can create posts too
    const adminPostId = await testCreatePost(adminToken, {
      ...testPost,
      title: 'Admin Test Post',
      content: 'This is an admin-created test post.'
    });
    if (adminPostId) {
      await testUpdatePost(adminToken, adminPostId, { title: 'Admin Updated Post' });
      await testPublishPost(adminToken, adminPostId);
    }
  }
}

// Main test execution
async function runTests() {
  log('🚀 Starting Blog API RBAC Tests...', 'info');
  log('Make sure the API server is running on http://localhost:3000', 'warning');
  
  try {
    // Test basic connectivity
    const healthCheck = await testHealthCheck();
    if (!healthCheck) {
      log('❌ Health check failed. Please ensure the API server is running.', 'error');
      return;
    }
    
    log('✅ Health check passed. Proceeding with tests...', 'success');
    
    // Test public endpoints
    await testGetPosts();
    
    // Test role-based access
    await testRoleBasedAccess();
    
    log('🎉 All tests completed!', 'success');
    
  } catch (error) {
    log(`❌ Test execution failed: ${error.message}`, 'error');
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  runTests().catch(console.error);
}

module.exports = {
  runTests,
  testHealthCheck,
  testUserRegistration,
  testUserLogin,
  testGetUserProfile,
  testCreatePost,
  testGetPosts,
  testGetMyPosts,
  testUpdatePost,
  testPublishPost,
  testSoftDeletePost,
  testRestorePost,
  testAdminDashboard,
  testGetAllUsers,
  testRoleBasedAccess
};
