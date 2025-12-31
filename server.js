/**
 * ESP32 OTA Backend Server
 * 
 * Production-ready Node.js backend for managing ESP32 OTA updates
 * Features:
 * - Firmware upload to GitHub Releases
 * - Version tracking and management
 * - MQTT-based OTA triggers
 * - Secure API with rate limiting
 * - Ephemeral filesystem compatible (Render)
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const crypto = require('crypto');
const mqtt = require('mqtt');

// Route handlers
const firmwareRoutes = require('./routes/firmware');
const otaRoutes = require('./routes/ota');

// Services
const GitHubService = require('./services/githubService');
const MQTTService = require('./services/mqttService');
const VersionStore = require('./services/versionStore');

// Initialize Express app
const app = express();
const PORT = process.env.PORT || 3000;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: false, // Allow admin UI to load
  crossOriginEmbedderPolicy: false
}));

// CORS configuration
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : ['http://localhost:3000'];

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) return callback(null, true);
    
    if (allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));

// Request logging
app.use(morgan('combined'));

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many requests from this IP, please try again later.'
});

app.use('/api/', limiter);

// Initialize services
const githubService = new GitHubService({
  token: process.env.GITHUB_TOKEN,
  owner: process.env.GITHUB_OWNER,
  repo: process.env.GITHUB_REPO
});

const mqttService = new MQTTService({
  broker: process.env.MQTT_BROKER,
  username: process.env.MQTT_USERNAME,
  password: process.env.MQTT_PASSWORD,
  clientId: process.env.MQTT_CLIENT_ID || 'ota-backend-' + Date.now()
});

const versionStore = new VersionStore();

// Make services available to routes
app.locals.githubService = githubService;
app.locals.mqttService = mqttService;
app.locals.versionStore = versionStore;

// Health check endpoint
app.get('/health', (req, res) => {
  const health = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services: {
      github: githubService.isConfigured(),
      mqtt: mqttService.isConnected(),
      versions: versionStore.getCount()
    }
  };
  res.json(health);
});

// Serve static files (admin UI)
app.use(express.static('public'));

// API routes
app.use('/api/firmware', firmwareRoutes);
app.use('/api/ota', otaRoutes);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  
  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      error: 'File upload error: ' + err.message
    });
  }
  
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal server error'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found'
  });
});

// Start server
async function startServer() {
  try {
    // Validate required environment variables
    const required = [
      'GITHUB_TOKEN',
      'GITHUB_OWNER',
      'GITHUB_REPO',
      'MQTT_BROKER'
    ];
    
    const missing = required.filter(key => !process.env[key]);
    if (missing.length > 0) {
      throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    }
    
    // Connect to MQTT broker
    await mqttService.connect();
    console.log('✓ Connected to MQTT broker');
    
    // Start Express server
    app.listen(PORT, () => {
      console.log('=========================================');
      console.log('  ESP32 OTA Backend Server');
      console.log('=========================================');
      console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`  Port: ${PORT}`);
      console.log(`  GitHub: ${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}`);
      console.log(`  MQTT: ${process.env.MQTT_BROKER}`);
      console.log('=========================================');
      console.log(`  Server ready at http://localhost:${PORT}`);
      console.log('=========================================');
    });
    
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down gracefully...');
  await mqttService.disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('SIGINT received, shutting down gracefully...');
  await mqttService.disconnect();
  process.exit(0);
});

// Start the server
startServer();

module.exports = app;
