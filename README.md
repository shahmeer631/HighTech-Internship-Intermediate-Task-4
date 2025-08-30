# Blog API with Role-Based Access Control (RBAC)

A comprehensive blog API built with Node.js, Express, and MongoDB that implements role-based access control with three user roles: Admin, Editor, and Viewer.

## 🚀 Features

- **Role-Based Access Control (RBAC)**
  - **Admin**: Full access to all features including user management
  - **Editor**: Can create, update, and delete their own posts
  - **Viewer**: Read-only access to public posts

- **Authentication & Authorization**
  - JWT-based authentication
  - Role-based middleware protection
  - Token expiration handling

- **Blog Management**
  - CRUD operations for posts
  - Soft delete functionality
  - Post status management (draft, published, archived)
  - SEO-friendly features (meta tags, slugs)

- **User Management**
  - User registration and authentication
  - Profile management
  - Role assignment and management

- **Admin Dashboard**
  - User statistics and overview
  - Post analytics
  - Audit logging and security monitoring
  - System health monitoring

- **Security Features**
  - Comprehensive audit logging
  - Rate limiting
  - Input validation
  - Security headers (Helmet)
  - CORS protection

## 🛠️ Tech Stack

- **Backend**: Node.js, Express.js
- **Database**: MongoDB with Mongoose ODM
- **Authentication**: JWT (JSON Web Tokens)
- **Security**: bcryptjs, helmet, express-rate-limit
- **Validation**: express-validator
- **Logging**: Winston
- **File Upload**: Multer

## 📋 Prerequisites

- Node.js (v14 or higher)
- MongoDB (v4.4 or higher)
- npm or yarn

## 🚀 Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd blog-api-rbac
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Environment Configuration**
   ```bash
   cp .env.example .env
   ```
   
   Edit `.env` file with your configuration:
   ```env
   # Server Configuration
   PORT=3000
   NODE_ENV=development
   
   # MongoDB Connection
   MONGODB_URI=mongodb://localhost:27017/blog-rbac
   
   # JWT Configuration
   JWT_SECRET=your-super-secret-jwt-key-change-in-production
   JWT_EXPIRES_IN=24h
   
   # Rate Limiting
   RATE_LIMIT_WINDOW_MS=900000
   RATE_LIMIT_MAX_REQUESTS=100
   
   # Logging
   LOG_LEVEL=info
   LOG_FILE=logs/app.log
   ```

4. **Start MongoDB**
   ```bash
   # Start MongoDB service
   mongod
   ```

5. **Run the application**
   ```bash
   # Development mode
   npm run dev
   
   # Production mode
   npm start
   ```

The API will be available at `http://localhost:3000`

## 📚 API Endpoints

### Authentication (`/api/auth`)

| Method | Endpoint | Description | Access |
|--------|----------|-------------|---------|
| POST | `/register` | User registration | Public |
| POST | `/login` | User login | Public |
| POST | `/logout` | User logout | Private |
| POST | `/change-password` | Change password | Private |
| GET | `/me` | Get current user profile | Private |
| POST | `/refresh-token` | Refresh JWT token | Private |

### Users (`/api/users`)

| Method | Endpoint | Description | Access |
|--------|----------|-------------|---------|
| GET | `/` | Get all users | Admin |
| GET | `/:id` | Get user by ID | Admin or own user |
| POST | `/` | Create new user | Admin |
| PUT | `/:id` | Update user | Admin or own user |
| DELETE | `/:id` | Deactivate user | Admin |
| PATCH | `/:id/activate` | Activate user | Admin |
| GET | `/:id/audit-logs` | Get user audit logs | Admin |

### Posts (`/api/posts`)

| Method | Endpoint | Description | Access |
|--------|----------|-------------|---------|
| GET | `/` | Get published posts | Public |
| GET | `/my-posts` | Get user's posts | Editor/Admin |
| GET | `/:id` | Get post by ID | Public (published) / Author/Admin |
| POST | `/` | Create new post | Editor/Admin |
| PUT | `/:id` | Update post | Author/Admin |
| DELETE | `/:id` | Soft delete post | Author/Admin |
| PATCH | `/:id/restore` | Restore deleted post | Author/Admin |
| PATCH | `/:id/publish` | Publish draft post | Author/Admin |
| GET | `/categories/list` | Get post categories | Public |
| GET | `/tags/list` | Get post tags | Public |

### Admin (`/api/admin`)

| Method | Endpoint | Description | Access |
|--------|----------|-------------|---------|
| GET | `/dashboard` | Admin dashboard overview | Admin |
| GET | `/users/overview` | Users overview and statistics | Admin |
| GET | `/posts/overview` | Posts overview and statistics | Admin |
| GET | `/audit-logs` | Get audit logs with filtering | Admin |
| GET | `/security-events` | Get security events | Admin |
| GET | `/audit-stats` | Get audit statistics | Admin |
| POST | `/audit-logs/cleanup` | Clean up old audit logs | Admin |
| GET | `/system-health` | Get system health information | Admin |

## 🔐 Role-Based Access Control

### Admin Role
- Full access to all endpoints
- User management (create, read, update, delete)
- Access to admin dashboard and analytics
- System monitoring and maintenance

### Editor Role
- Create, read, update, and delete their own posts
- Access to post management features
- Cannot access user management or admin features

### Viewer Role
- Read-only access to public posts
- Cannot create, edit, or delete content
- Basic user profile management

## 📝 Sample Requests

### User Registration
```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "john_doe",
    "email": "john@example.com",
    "password": "SecurePass123",
    "role": "editor",
    "profile": {
      "firstName": "John",
      "lastName": "Doe",
      "bio": "A passionate writer"
    }
  }'
```

### User Login
```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "john@example.com",
    "password": "SecurePass123"
  }'
```

### Create Post (with authentication)
```bash
curl -X POST http://localhost:3000/api/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -d '{
    "title": "Getting Started with Node.js",
    "content": "Node.js is a powerful JavaScript runtime...",
    "excerpt": "Learn the basics of Node.js development",
    "tags": ["nodejs", "javascript", "backend"],
    "category": "Programming",
    "status": "draft"
  }'
```

### Get Admin Dashboard
```bash
curl -X GET http://localhost:3000/api/admin/dashboard \
  -H "Authorization: Bearer ADMIN_JWT_TOKEN"
```

## 🔒 Security Features

- **JWT Authentication**: Secure token-based authentication
- **Password Hashing**: bcryptjs with salt rounds
- **Rate Limiting**: API rate limiting to prevent abuse
- **Input Validation**: Comprehensive request validation
- **Security Headers**: Helmet.js for security headers
- **CORS Protection**: Configurable cross-origin resource sharing
- **Audit Logging**: Complete audit trail of all actions
- **Role-Based Access**: Granular permission control

## 📊 Audit Logging

The system maintains comprehensive audit logs for:
- User authentication events
- CRUD operations on posts and users
- Admin actions and system changes
- Security events and unauthorized access attempts
- API usage patterns

## 🧪 Testing

```bash
# Run tests
npm test

# Run tests in watch mode
npm run test:watch
```

## 📁 Project Structure

```
blog-api-rbac/
├── config/
│   └── database.js          # Database connection configuration
├── middleware/
│   ├── auth.js              # Authentication and authorization middleware
│   └── errorHandler.js      # Error handling middleware
├── models/
│   ├── User.js              # User model with role management
│   ├── Post.js              # Post model with soft delete
│   └── AuditLog.js          # Audit logging model
├── routes/
│   ├── auth.js              # Authentication routes
│   ├── users.js             # User management routes
│   ├── posts.js             # Post management routes
│   └── admin.js             # Admin dashboard routes
├── utils/
│   └── logger.js            # Winston logging configuration
├── logs/                    # Application logs directory
├── .env.example             # Environment variables template
├── package.json             # Project dependencies and scripts
├── server.js                # Main application entry point
└── README.md                # This file
```

## 🚀 Deployment

### Environment Variables for Production
```env
NODE_ENV=production
PORT=3000
MONGODB_URI=mongodb://your-production-db
JWT_SECRET=your-production-secret-key
JWT_EXPIRES_IN=24h
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
LOG_LEVEL=warn
```

### PM2 Deployment
```bash
# Install PM2 globally
npm install -g pm2

# Start application with PM2
pm2 start server.js --name "blog-api-rbac"

# Monitor application
pm2 monit

# View logs
pm2 logs blog-api-rbac
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

For support and questions:
- Create an issue in the repository
- Contact the development team
- Check the documentation and examples

## 🔄 Changelog

### Version 1.0.0
- Initial release with RBAC implementation
- Complete authentication system
- Blog post management with soft delete
- Admin dashboard and analytics
- Comprehensive audit logging
- Security features and middleware

---

**Built with ❤️ using Node.js, Express, and MongoDB**
"# HighTech-Internship-Intermediate-Task-4" 
