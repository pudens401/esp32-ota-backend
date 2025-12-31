/**
 * Version Store
 * 
 * In-memory storage for firmware version metadata
 * Compatible with Render's ephemeral filesystem
 * 
 * Note: For production with multiple server instances,
 * consider using Redis or a database for shared state
 */

const crypto = require('crypto');

class VersionStore {
  constructor() {
    // Store versions as Map: version -> metadata
    this.versions = new Map();
    
    // Track latest version
    this.latestVersion = null;
    
    // Track active version per device (optional)
    this.deviceVersions = new Map();
  }
  
  /**
   * Add or update firmware version
   * 
   * @param {Object} versionData - Version metadata
   * @returns {Object} Stored version data
   */
  addVersion(versionData) {
    const {
      version,
      url,
      sha256,
      size,
      releaseId,
      releaseNotes,
      uploadedAt
    } = versionData;
    
    // Validate required fields
    if (!version || !url || !sha256 || !size) {
      throw new Error('Missing required version fields');
    }
    
    // Validate version format (semantic versioning)
    if (!this.isValidVersion(version)) {
      throw new Error('Invalid version format. Use semantic versioning (e.g., 1.0.0)');
    }
    
    const metadata = {
      version,
      url,
      sha256,
      size,
      releaseId,
      releaseNotes: releaseNotes || '',
      uploadedAt: uploadedAt || new Date().toISOString(),
      isLatest: false
    };
    
    this.versions.set(version, metadata);
    
    // Auto-set as latest if it's the first version or newer
    if (!this.latestVersion || this.compareVersions(version, this.latestVersion) > 0) {
      this.setLatest(version);
    }
    
    console.log(`✓ Added version: ${version} (${size} bytes)`);
    return metadata;
  }
  
  /**
   * Get version metadata
   * 
   * @param {string} version - Version string
   * @returns {Object|null} Version metadata
   */
  getVersion(version) {
    return this.versions.get(version) || null;
  }
  
  /**
   * Get all versions
   * 
   * @param {boolean} sortDesc - Sort by version descending
   * @returns {Array} Array of version metadata
   */
  getAllVersions(sortDesc = true) {
    const versions = Array.from(this.versions.values());
    
    if (sortDesc) {
      versions.sort((a, b) => this.compareVersions(b.version, a.version));
    }
    
    return versions;
  }
  
  /**
   * Get latest version metadata
   * 
   * @returns {Object|null} Latest version metadata
   */
  getLatest() {
    if (!this.latestVersion) {
      return null;
    }
    return this.versions.get(this.latestVersion);
  }
  
  /**
   * Set a version as latest
   * 
   * @param {string} version - Version string
   * @returns {boolean} Success status
   */
  setLatest(version) {
    if (!this.versions.has(version)) {
      throw new Error(`Version ${version} not found`);
    }
    
    // Unmark previous latest
    if (this.latestVersion) {
      const prev = this.versions.get(this.latestVersion);
      if (prev) prev.isLatest = false;
    }
    
    // Mark new latest
    this.latestVersion = version;
    const latest = this.versions.get(version);
    latest.isLatest = true;
    
    console.log(`✓ Set latest version: ${version}`);
    return true;
  }
  
  /**
   * Delete a version
   * 
   * @param {string} version - Version string
   * @returns {boolean} Success status
   */
  deleteVersion(version) {
    if (!this.versions.has(version)) {
      return false;
    }
    
    // Prevent deleting latest version
    if (version === this.latestVersion) {
      throw new Error('Cannot delete latest version. Set another version as latest first.');
    }
    
    this.versions.delete(version);
    console.log(`✓ Deleted version: ${version}`);
    return true;
  }
  
  /**
   * Get version count
   * 
   * @returns {number} Number of stored versions
   */
  getCount() {
    return this.versions.size;
  }
  
  /**
   * Check if version exists
   * 
   * @param {string} version - Version string
   * @returns {boolean} True if exists
   */
  hasVersion(version) {
    return this.versions.has(version);
  }
  
  /**
   * Compare two semantic versions
   * 
   * @param {string} v1 - First version
   * @param {string} v2 - Second version
   * @returns {number} -1 if v1 < v2, 0 if equal, 1 if v1 > v2
   */
  compareVersions(v1, v2) {
    const parts1 = v1.split('.').map(Number);
    const parts2 = v2.split('.').map(Number);
    
    for (let i = 0; i < 3; i++) {
      const p1 = parts1[i] || 0;
      const p2 = parts2[i] || 0;
      
      if (p1 > p2) return 1;
      if (p1 < p2) return -1;
    }
    
    return 0;
  }
  
  /**
   * Validate semantic version format
   * 
   * @param {string} version - Version string
   * @returns {boolean} True if valid
   */
  isValidVersion(version) {
    const regex = /^\d+\.\d+\.\d+$/;
    return regex.test(version);
  }
  
  /**
   * Check if remote version is newer than current
   * 
   * @param {string} currentVersion - Current version
   * @param {string} remoteVersion - Remote version
   * @returns {boolean} True if remote is newer
   */
  isNewerVersion(currentVersion, remoteVersion) {
    return this.compareVersions(remoteVersion, currentVersion) > 0;
  }
  
  /**
   * Get OTA metadata for ESP32
   * 
   * @param {string} deviceId - Device identifier (optional)
   * @param {string} currentVersion - Device's current version (optional)
   * @returns {Object} OTA metadata
   */
  getOTAMetadata(deviceId = null, currentVersion = null) {
    const latest = this.getLatest();
    
    if (!latest) {
      return {
        available: false,
        message: 'No firmware available'
      };
    }
    
    // Check if update is needed
    const updateAvailable = currentVersion 
      ? this.isNewerVersion(currentVersion, latest.version)
      : true;
    
    return {
      available: updateAvailable,
      version: latest.version,
      currentVersion: currentVersion,
      url: latest.url,
      sha256: latest.sha256,
      size: latest.size,
      releaseNotes: latest.releaseNotes
    };
  }
  
  /**
   * Track device version
   * 
   * @param {string} deviceId - Device identifier
   * @param {string} version - Current firmware version
   * @param {Object} metadata - Additional device metadata
   */
  updateDeviceVersion(deviceId, version, metadata = {}) {
    this.deviceVersions.set(deviceId, {
      version,
      lastSeen: new Date().toISOString(),
      ...metadata
    });
  }
  
  /**
   * Get device version info
   * 
   * @param {string} deviceId - Device identifier
   * @returns {Object|null} Device version info
   */
  getDeviceVersion(deviceId) {
    return this.deviceVersions.get(deviceId) || null;
  }
  
  /**
   * Get all device versions
   * 
   * @returns {Array} Array of device version info
   */
  getAllDeviceVersions() {
    return Array.from(this.deviceVersions.entries()).map(([deviceId, data]) => ({
      deviceId,
      ...data
    }));
  }
  
  /**
   * Export store data (for backup/restore)
   * 
   * @returns {Object} Serialized store data
   */
  export() {
    return {
      versions: Array.from(this.versions.entries()),
      latestVersion: this.latestVersion,
      deviceVersions: Array.from(this.deviceVersions.entries()),
      exportedAt: new Date().toISOString()
    };
  }
  
  /**
   * Import store data (for backup/restore)
   * 
   * @param {Object} data - Serialized store data
   */
  import(data) {
    if (data.versions) {
      this.versions = new Map(data.versions);
    }
    if (data.latestVersion) {
      this.latestVersion = data.latestVersion;
    }
    if (data.deviceVersions) {
      this.deviceVersions = new Map(data.deviceVersions);
    }
    console.log(`✓ Imported ${this.versions.size} versions`);
  }
}

module.exports = VersionStore;
