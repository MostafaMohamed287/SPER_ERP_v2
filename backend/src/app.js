const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const env = require('./config/env');
const AppError = require('./utils/AppError');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || env.CORS_ORIGINS.includes(origin)) return callback(null, true);
    return callback(new AppError(403, 'Origin is not allowed by CORS.', 'CORS_FORBIDDEN'));
  },
  credentials: false
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

app.get(`${env.API_PREFIX}/health`, (_req, res) => {
  res.json({ success: true, data: { status: 'ok', service: 'sper-erp-api', timestamp: new Date().toISOString() } });
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { code: 'LOGIN_RATE_LIMIT', message: 'Too many login attempts. Try again later.' } }
});

const authRoutes = require('./modules/auth/auth.routes');
app.use(`${env.API_PREFIX}/auth/login`, loginLimiter);
app.use(`${env.API_PREFIX}/auth`, authRoutes);
app.use(`${env.API_PREFIX}/dashboard`, require('./modules/dashboard/dashboard.routes'));
app.use(`${env.API_PREFIX}/users`, require('./modules/users/users.routes'));
app.use(`${env.API_PREFIX}/attendance`, require('./modules/attendance/attendance.routes'));
app.use(`${env.API_PREFIX}/leaves`, require('./modules/leaves/leaves.routes'));
app.use(`${env.API_PREFIX}/inventory`, require('./modules/inventory/inventory.routes'));
app.use(`${env.API_PREFIX}/finance`, require('./modules/finance/finance.routes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
