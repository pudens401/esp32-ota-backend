/**
 * GitHub Service
 * 
 * Handles all GitHub API interactions:
 * - Create releases
 * - Upload firmware assets
 * - List releases
 * - Delete releases (cleanup)
 */

const axios = require('axios');
const FormData = require('form-data');

class GitHubService {
  constructor(config) {
    this.token = config.token;
    this.owner = config.owner;
    this.repo = config.repo;
    this.baseURL = 'https://api.github.com';
    
    // Configure axios with authentication
    this.api = axios.create({
      baseURL: this.baseURL,
      headers: {
        'Authorization': `token ${this.token}`,
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'ESP32-OTA-Backend'
      },
      timeout: 30000 // 30 seconds
    });
  }
  
  /**
   * Check if GitHub is properly configured
   */
  isConfigured() {
    return !!(this.token && this.owner && this.repo);
  }
  
  /**
   * Create a new GitHub release
   * 
   * @param {string} version - Semantic version (e.g., "1.0.0")
   * @param {string} notes - Release notes (optional)
   * @returns {Promise<Object>} Release data
   */
  async createRelease(version, notes = '') {
    try {
      const tagName = `v${version}`;
      const response = await this.api.post(`/repos/${this.owner}/${this.repo}/releases`, {
        tag_name: tagName,
        name: `Firmware ${version}`,
        body: notes || `OTA firmware version ${version}`,
        draft: false,
        prerelease: false
      });
      
      console.log(`✓ Created GitHub release: ${tagName}`);
      return response.data;
      
    } catch (error) {
      if (error.response?.status === 422) {
        // Release already exists
        throw new Error(`Release v${version} already exists`);
      }
      throw new Error(`GitHub API error: ${error.message}`);
    }
  }
  
  /**
   * Upload firmware binary as release asset
   * 
   * @param {number} releaseId - GitHub release ID
   * @param {Buffer} fileBuffer - Firmware binary data
   * @param {string} fileName - Asset filename
   * @returns {Promise<Object>} Asset data with download URL
   */
  async uploadAsset(releaseId, fileBuffer, fileName = 'firmware.bin') {
    try {
      // GitHub uses a different subdomain for uploads
      const uploadURL = `https://uploads.github.com/repos/${this.owner}/${this.repo}/releases/${releaseId}/assets`;
      
      const response = await axios.post(
        `${uploadURL}?name=${fileName}`,
        fileBuffer,
        {
          headers: {
            'Authorization': `token ${this.token}`,
            'Content-Type': 'application/octet-stream',
            'Content-Length': fileBuffer.length
          },
          maxContentLength: Infinity,
          maxBodyLength: Infinity,
          timeout: 120000 // 2 minutes for large files
        }
      );
      
      console.log(`✓ Uploaded asset: ${fileName} (${fileBuffer.length} bytes)`);
      return {
        id: response.data.id,
        name: response.data.name,
        size: response.data.size,
        url: response.data.browser_download_url,
        downloadURL: response.data.browser_download_url
      };
      
    } catch (error) {
      throw new Error(`Failed to upload asset: ${error.message}`);
    }
  }
  
  /**
   * Get release by tag name
   * 
   * @param {string} version - Version string
   * @returns {Promise<Object>} Release data
   */
  async getRelease(version) {
    try {
      const tagName = `v${version}`;
      const response = await this.api.get(
        `/repos/${this.owner}/${this.repo}/releases/tags/${tagName}`
      );
      return response.data;
    } catch (error) {
      if (error.response?.status === 404) {
        return null;
      }
      throw new Error(`Failed to get release: ${error.message}`);
    }
  }
  
  /**
   * List all releases
   * 
   * @param {number} perPage - Results per page (max 100)
   * @returns {Promise<Array>} Array of releases
   */
  async listReleases(perPage = 30) {
    try {
      const response = await this.api.get(
        `/repos/${this.owner}/${this.repo}/releases`,
        {
          params: { per_page: perPage }
        }
      );
      return response.data;
    } catch (error) {
      throw new Error(`Failed to list releases: ${error.message}`);
    }
  }
  
  /**
   * Delete a release by ID
   * 
   * @param {number} releaseId - GitHub release ID
   * @returns {Promise<boolean>} Success status
   */
  async deleteRelease(releaseId) {
    try {
      await this.api.delete(`/repos/${this.owner}/${this.repo}/releases/${releaseId}`);
      console.log(`✓ Deleted release ID: ${releaseId}`);
      return true;
    } catch (error) {
      throw new Error(`Failed to delete release: ${error.message}`);
    }
  }
  
  /**
   * Get repository information
   * 
   * @returns {Promise<Object>} Repository data
   */
  async getRepoInfo() {
    try {
      const response = await this.api.get(`/repos/${this.owner}/${this.repo}`);
      return {
        name: response.data.name,
        fullName: response.data.full_name,
        private: response.data.private,
        url: response.data.html_url
      };
    } catch (error) {
      throw new Error(`Failed to get repo info: ${error.message}`);
    }
  }
  
  /**
   * Check if release exists
   * 
   * @param {string} version - Version string
   * @returns {Promise<boolean>} True if exists
   */
  async releaseExists(version) {
    const release = await this.getRelease(version);
    return release !== null;
  }
  
  /**
   * Get download URL for a specific version's firmware
   * 
   * @param {string} version - Version string
   * @param {string} assetName - Asset filename (default: firmware.bin)
   * @returns {Promise<string>} Download URL
   */
  async getDownloadURL(version, assetName = 'firmware.bin') {
    try {
      const release = await this.getRelease(version);
      if (!release) {
        throw new Error(`Release v${version} not found`);
      }
      
      const asset = release.assets.find(a => a.name === assetName);
      if (!asset) {
        throw new Error(`Asset ${assetName} not found in release v${version}`);
      }
      
      return asset.browser_download_url;
    } catch (error) {
      throw new Error(`Failed to get download URL: ${error.message}`);
    }
  }
}

module.exports = GitHubService;
