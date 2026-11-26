import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import passport from 'passport';
import dotenv from 'dotenv';

import { configurePassport } from './config/passport.js';
import { setIO } from './socket.js';
import authRoutes from './routes/auth.js';
import taskRoutes from './routes/tasks.js';
import historyRoutes from './routes/history.js';
import adminRoutes from './routes/admin.js';
import userRoutes from './routes/users.js';
import categoryRoutes from './routes/categories.js';
import periodicTaskRoutes from './routes/periodicTasks.js';
import deviceRoutes from './routes/devices.js';
import deviceActivationRoutes from './routes/deviceActivation.js';
import riegoRoutes from './routes/riego.js';
import activityRoutes from './routes/activity.js';
import ingestionRoutes from './routes/ingestion.js';
import flowRoutes from './routes/flow.js';
import cameraRoutes from './routes/cameras.js';
import { init as initRiego } from './services/riegoQueue.js';
import { init as initScheduler } from './services/deviceScheduler.js';
import { isAllowedOrigin } from './config/allowedOrigins.js';
import { loadCameraConfig } from './services/cameraConfig.js';

process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught exception:', err.message, err.stack);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error('[FATAL] Unhandled rejection:', reason);
  process.exit(1);
});

dotenv.config();

const app = express();
const httpServer = createServer(app);
const PORT = process.env.PORT || 3001;

// CORS configuration - allows local network access
const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) return callback(null, true);

    // Allow localhost, local network IPs, nip.io domains and FRONTEND_URL
    if (isAllowedOrigin(origin)) {
      return callback(null, true);
    }

    callback(new Error('Not allowed by CORS'));
  },
  credentials: true
};

// Set up Socket.io
const io = new Server(httpServer, {
  cors: corsOptions
});

setIO(io);

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Middleware
app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());
app.use(passport.initialize());

// Configure Passport
configurePassport();

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/users', userRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/periodic-tasks', periodicTaskRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/devices', deviceActivationRoutes);
app.use('/api/riego', riegoRoutes);
app.use('/api/activity', activityRoutes);
app.use('/api/ingestion', ingestionRoutes);
app.use('/api/flow', flowRoutes);
app.use('/api/cameras', cameraRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

// Initialize Riego queue (startup safety + watchdog + shutdown handlers)
initRiego();
initScheduler();

// Report a malformed cameras.json at start rather than on the first request.
const cameraConfig = loadCameraConfig();
if (!cameraConfig.error) console.log(`Cameras: ${cameraConfig.cameras.length} configured`);

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Local: http://localhost:${PORT}`);
  console.log(`Network: http://0.0.0.0:${PORT} (use your local IP)`);
});
