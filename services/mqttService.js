/**
 * MQTT Service
 * 
 * Manages MQTT connections and message publishing for OTA triggers
 * Features:
 * - Auto-reconnect
 * - QoS 1 (at-least-once delivery)
 * - Retained messages for offline devices
 * - Connection state management
 */

const mqtt = require('mqtt');

class MQTTService {
  constructor(config) {
    this.broker = config.broker;
    this.username = config.username;
    this.password = config.password;
    this.clientId = config.clientId;
    this.client = null;
    this.connected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
  }
  
  /**
   * Connect to MQTT broker
   * 
   * @returns {Promise<void>}
   */
  async connect() {
    return new Promise((resolve, reject) => {
      const options = {
        clientId: this.clientId,
        clean: true,
        reconnectPeriod: 5000, // 5 seconds
        connectTimeout: 30000, // 30 seconds
        keepalive: 60,
        will: {
          topic: 'ota/backend/status',
          payload: JSON.stringify({ status: 'offline', timestamp: Date.now() }),
          qos: 1,
          retain: true
        }
      };
      
      // Add authentication if provided
      if (this.username) {
        options.username = this.username;
      }
      if (this.password) {
        options.password = this.password;
      }
      
      this.client = mqtt.connect(this.broker, options);
      
      this.client.on('connect', () => {
        console.log('✓ MQTT connected to', this.broker);
        this.connected = true;
        this.reconnectAttempts = 0;
        
        // Publish online status
        this.publish('ota/backend/status', {
          status: 'online',
          timestamp: Date.now()
        }, { retain: true });
        
        resolve();
      });
      
      this.client.on('error', (error) => {
        console.error('MQTT error:', error.message);
        this.connected = false;
        
        if (this.reconnectAttempts === 0) {
          // Only reject on first connection attempt
          reject(error);
        }
      });
      
      this.client.on('offline', () => {
        console.warn('MQTT offline');
        this.connected = false;
      });
      
      this.client.on('reconnect', () => {
        this.reconnectAttempts++;
        console.log(`MQTT reconnecting... (attempt ${this.reconnectAttempts})`);
        
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
          console.error('Max MQTT reconnect attempts reached');
          this.client.end();
        }
      });
      
      this.client.on('close', () => {
        console.log('MQTT connection closed');
        this.connected = false;
      });
    });
  }
  
  /**
   * Disconnect from MQTT broker
   * 
   * @returns {Promise<void>}
   */
  async disconnect() {
    if (this.client) {
      // Publish offline status before disconnecting
      await this.publish('ota/backend/status', {
        status: 'offline',
        timestamp: Date.now()
      }, { retain: true });
      
      return new Promise((resolve) => {
        this.client.end(false, {}, () => {
          console.log('MQTT disconnected');
          this.connected = false;
          resolve();
        });
      });
    }
  }
  
  /**
   * Check if connected to MQTT broker
   * 
   * @returns {boolean}
   */
  isConnected() {
    return this.connected && this.client && this.client.connected;
  }
  
  /**
   * Publish message to topic
   * 
   * @param {string} topic - MQTT topic
   * @param {Object|string} payload - Message payload
   * @param {Object} options - Publish options (qos, retain)
   * @returns {Promise<void>}
   */
  async publish(topic, payload, options = {}) {
    if (!this.isConnected()) {
      throw new Error('MQTT not connected');
    }
    
    const message = typeof payload === 'string' 
      ? payload 
      : JSON.stringify(payload);
    
    const publishOptions = {
      qos: options.qos || 1, // At-least-once delivery
      retain: options.retain || false
    };
    
    return new Promise((resolve, reject) => {
      this.client.publish(topic, message, publishOptions, (error) => {
        if (error) {
          console.error(`Failed to publish to ${topic}:`, error.message);
          reject(error);
        } else {
          console.log(`✓ Published to ${topic}:`, message.substring(0, 100));
          resolve();
        }
      });
    });
  }
  
  /**
   * Trigger OTA update for a specific device
   * 
   * @param {string} deviceId - Device identifier
   * @param {Object} otaData - OTA update data (version, url, sha256, size)
   * @returns {Promise<void>}
   */
  async triggerDeviceOTA(deviceId, otaData) {
    const topic = `ota/${deviceId}`;
    const payload = {
      action: 'update',
      version: otaData.version,
      url: otaData.url,
      sha256: otaData.sha256,
      size: otaData.size,
      timestamp: Date.now()
    };
    
    // Use retained message so offline devices receive it on reconnect
    await this.publish(topic, payload, { qos: 1, retain: true });
    
    console.log(`✓ OTA triggered for device: ${deviceId} -> v${otaData.version}`);
  }
  
  /**
   * Trigger OTA update for a device group
   * 
   * @param {string} groupId - Group identifier
   * @param {Object} otaData - OTA update data
   * @returns {Promise<void>}
   */
  async triggerGroupOTA(groupId, otaData) {
    const topic = `ota/group/${groupId}`;
    const payload = {
      action: 'update',
      version: otaData.version,
      url: otaData.url,
      sha256: otaData.sha256,
      size: otaData.size,
      timestamp: Date.now()
    };
    
    await this.publish(topic, payload, { qos: 1, retain: true });
    
    console.log(`✓ OTA triggered for group: ${groupId} -> v${otaData.version}`);
  }
  
  /**
   * Subscribe to device status topics
   * 
   * @param {Function} callback - Message handler
   */
  subscribeToDeviceStatus(callback) {
    if (!this.isConnected()) {
      throw new Error('MQTT not connected');
    }
    
    const statusTopic = 'ota/+/status'; // Wildcard for all devices
    
    this.client.subscribe(statusTopic, { qos: 1 }, (error) => {
      if (error) {
        console.error('Failed to subscribe to device status:', error.message);
      } else {
        console.log(`✓ Subscribed to: ${statusTopic}`);
      }
    });
    
    this.client.on('message', (topic, message) => {
      if (topic.startsWith('ota/') && topic.endsWith('/status')) {
        try {
          const data = JSON.parse(message.toString());
          const deviceId = topic.split('/')[1];
          callback(deviceId, data);
        } catch (error) {
          console.error('Failed to parse device status message:', error.message);
        }
      }
    });
  }
  
  /**
   * Cancel OTA update for a device
   * 
   * @param {string} deviceId - Device identifier
   * @returns {Promise<void>}
   */
  async cancelDeviceOTA(deviceId) {
    const topic = `ota/${deviceId}`;
    const payload = {
      action: 'cancel',
      timestamp: Date.now()
    };
    
    await this.publish(topic, payload, { qos: 1, retain: true });
    
    console.log(`✓ OTA cancelled for device: ${deviceId}`);
  }
}

module.exports = MQTTService;
