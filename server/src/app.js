import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import apiRoutes from './routes/index.js';
import { ApiError } from './utils/ApiError.js';
import { sendResponse } from './utils/ApiResponse.js';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', env.trustProxy);

// Security HTTP headers
app.use(helmet());

// Credentialed CORS restricted strictly to explicitly configured frontend origins
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser clients (Postman, curl, server-to-server) without an Origin header
      if (!origin) {
        return callback(null, true);
      }

      if (env.corsOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new ApiError(403, 'CORS origin is not allowed.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

// HTTP request logging
app.use(morgan(env.isProduction ? 'combined' : 'dev'));

// Request body & HttpOnly cookie parsing
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// Root API metadata
app.get('/', (_req, res) =>
  sendResponse(res, 200, 'Career Management System API', {
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      databaseHealth: '/api/health/db',
      adminLogin: '/api/admin/login',
      adminLogout: '/api/admin/logout',
      adminProfile: '/api/admin/me',
      adminDashboard: '/api/admin/dashboard',
      publicJobs: '/api/jobs',
      adminJobs: '/api/jobs/admin/all',
      applications: '/api/applications',
      queries: '/api/queries',
    },
  }),
);

// API routes with global baseline rate limiting
app.use('/api', apiRateLimiter, apiRoutes);

// 404 and centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
