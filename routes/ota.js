/**
 * OTA Routes
 * 
 * Handles OTA triggers, metadata requests, and device status
 */

const express = require('express');
const router = express.Router();

/**
 * GET /api/ota/metadata
 * 
 * Get OTA metadata for ESP32 devices
 * 
 * Query params:
 * - device: Device ID (optional)
 * - current: Current firmware version (optional)
 */
router.get('/metadata', (req, res) => {
  try {
    const { device, current } = req.query;
    const { versionStore } = req.app.locals;
    
    // Get OTA metadata
    const metadata = versionStore.getOTAMetadata(device, current);
    
    // Update device tracking if provided
    if (device && current) {
      versionStore.updateDeviceVersion(device, current, {
        lastChecked: new Date().toISOString()
      });
    }
    
    res.json({
      success: true,
      data: metadata
    });
    
  } catch (error) {
    console.error('Get OTA metadata error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/ota/trigger
 * 
 * Trigger OTA update via MQTT
 * 
 * Body:
 * - deviceId: Device identifier (required)
 * - version: Firmware version to deploy (optional, defaults to latest)
 * - groupId: Group identifier (optional, for group updates)
 */
router.post('/trigger', express.json(), async (req, res) => {
  try {
    const { deviceId, version, groupId } = req.body;
    const { versionStore, mqttService } = req.app.locals;
    
    // Validate input
    if (!deviceId && !groupId) {
      return res.status(400).json({
        success: false,
        error: 'Either deviceId or groupId is required'
      });
    }
    
    // Get version data
    let versionData;
    if (version) {
      versionData = versionStore.getVersion(version);
      if (!versionData) {
        return res.status(404).json({
          success: false,
          error: `Version ${version} not found`
        });
      }
    } else {
      versionData = versionStore.getLatest();
      if (!versionData) {
        return res.status(404).json({
          success: false,
          error: 'No firmware versions available'
        });
      }
    }
    
    // Prepare OTA data
    const otaData = {
      version: versionData.version,
      url: versionData.url,
      sha256: versionData.sha256,
      size: versionData.size
    };
    
    // Trigger OTA
    if (groupId) {
      await mqttService.triggerGroupOTA(groupId, otaData);
      res.json({
        success: true,
        message: `OTA triggered for group: ${groupId}`,
        data: otaData
      });
    } else {
      await mqttService.triggerDeviceOTA(deviceId, otaData);
      res.json({
        success: true,
        message: `OTA triggered for device: ${deviceId}`,
        data: otaData
      });
    }
    
  } catch (error) {
    console.error('Trigger OTA error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/ota/cancel
 * 
 * Cancel OTA update for a device
 * 
 * Body:
 * - deviceId: Device identifier
 */
router.post('/cancel', express.json(), async (req, res) => {
  try {
    const { deviceId } = req.body;
    
    if (!deviceId) {
      return res.status(400).json({
        success: false,
        error: 'deviceId is required'
      });
    }
    
    const { mqttService } = req.app.locals;
    
    await mqttService.cancelDeviceOTA(deviceId);
    
    res.json({
      success: true,
      message: `OTA cancelled for device: ${deviceId}`
    });
    
  } catch (error) {
    console.error('Cancel OTA error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/ota/devices
 * 
 * Get all tracked devices and their versions
 */
router.get('/devices', (req, res) => {
  try {
    const { versionStore } = req.app.locals;
    const devices = versionStore.getAllDeviceVersions();
    
    res.json({
      success: true,
      count: devices.length,
      data: devices
    });
    
  } catch (error) {
    console.error('Get devices error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/ota/device/:deviceId
 * 
 * Get specific device version info
 */
router.get('/device/:deviceId', (req, res) => {
  try {
    const { deviceId } = req.params;
    const { versionStore } = req.app.locals;
    
    const device = versionStore.getDeviceVersion(deviceId);
    
    if (!device) {
      return res.status(404).json({
        success: false,
        error: `Device ${deviceId} not found`
      });
    }
    
    res.json({
      success: true,
      data: device
    });
    
  } catch (error) {
    console.error('Get device error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/ota/device/report
 * 
 * Device reports its status
 * 
 * Body:
 * - deviceId: Device identifier
 * - version: Current firmware version
 * - status: Device status (online, updating, error, etc.)
 * - metadata: Additional device metadata
 */
router.post('/device/report', express.json(), (req, res) => {
  try {
    const { deviceId, version, status, metadata } = req.body;
    
    if (!deviceId || !version) {
      return res.status(400).json({
        success: false,
        error: 'deviceId and version are required'
      });
    }
    
    const { versionStore } = req.app.locals;
    
    versionStore.updateDeviceVersion(deviceId, version, {
      status: status || 'online',
      ...metadata,
      lastSeen: new Date().toISOString()
    });
    
    res.json({
      success: true,
      message: 'Device status updated'
    });
    
  } catch (error) {
    console.error('Device report error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

module.exports = router;
