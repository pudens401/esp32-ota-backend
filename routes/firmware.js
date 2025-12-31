/**
 * Firmware Routes
 * 
 * Handles firmware upload, version management, and listing
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const crypto = require('crypto');

// Configure multer for memory storage (Render ephemeral filesystem)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max
  },
  fileFilter: (req, file, cb) => {
    // Only accept .bin files
    if (file.originalname.endsWith('.bin')) {
      cb(null, true);
    } else {
      cb(new Error('Only .bin files are allowed'));
    }
  }
});

/**
 * POST /api/firmware/upload
 * 
 * Upload firmware binary to GitHub Releases
 * 
 * Body (multipart/form-data):
 * - file: .bin file
 * - version: Semantic version (e.g., "1.0.0")
 * - releaseNotes: Optional release notes
 */
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    const { version, releaseNotes } = req.body;
    const file = req.file;
    
    // Validate inputs
    if (!file) {
      return res.status(400).json({
        success: false,
        error: 'No file uploaded'
      });
    }
    
    if (!version) {
      return res.status(400).json({
        success: false,
        error: 'Version is required'
      });
    }
    
    // Validate version format
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid version format. Use semantic versioning (e.g., 1.0.0)'
      });
    }
    
    const { versionStore, githubService } = req.app.locals;
    
    // Check if version already exists
    if (versionStore.hasVersion(version)) {
      return res.status(409).json({
        success: false,
        error: `Version ${version} already exists`
      });
    }
    
    // Compute SHA-256 hash
    const sha256 = crypto
      .createHash('sha256')
      .update(file.buffer)
      .digest('hex');
    
    console.log(`Processing upload: ${file.originalname} (${file.size} bytes)`);
    console.log(`Version: ${version}, SHA-256: ${sha256}`);
    
    // Create GitHub release
    const release = await githubService.createRelease(version, releaseNotes);
    
    // Upload firmware as release asset
    const asset = await githubService.uploadAsset(
      release.id,
      file.buffer,
      'firmware.bin'
    );
    
    // Store version metadata
    const versionData = versionStore.addVersion({
      version,
      url: asset.downloadURL,
      sha256,
      size: file.size,
      releaseId: release.id,
      releaseNotes: releaseNotes || '',
      uploadedAt: new Date().toISOString()
    });
    
    res.json({
      success: true,
      message: 'Firmware uploaded successfully',
      data: versionData
    });
    
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/firmware/versions
 * 
 * List all firmware versions
 */
router.get('/versions', (req, res) => {
  try {
    const { versionStore } = req.app.locals;
    const versions = versionStore.getAllVersions(true); // Sort descending
    
    res.json({
      success: true,
      count: versions.length,
      data: versions
    });
    
  } catch (error) {
    console.error('List versions error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/firmware/version/:version
 * 
 * Get specific version metadata
 */
router.get('/version/:version', (req, res) => {
  try {
    const { version } = req.params;
    const { versionStore } = req.app.locals;
    
    const versionData = versionStore.getVersion(version);
    
    if (!versionData) {
      return res.status(404).json({
        success: false,
        error: `Version ${version} not found`
      });
    }
    
    res.json({
      success: true,
      data: versionData
    });
    
  } catch (error) {
    console.error('Get version error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/firmware/latest
 * 
 * Get latest firmware version
 */
router.get('/latest', (req, res) => {
  try {
    const { versionStore } = req.app.locals;
    const latest = versionStore.getLatest();
    
    if (!latest) {
      return res.status(404).json({
        success: false,
        error: 'No firmware versions available'
      });
    }
    
    res.json({
      success: true,
      data: latest
    });
    
  } catch (error) {
    console.error('Get latest error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/firmware/set-latest
 * 
 * Set a specific version as latest
 * 
 * Body:
 * - version: Version to set as latest
 */
router.post('/set-latest', express.json(), (req, res) => {
  try {
    const { version } = req.body;
    
    if (!version) {
      return res.status(400).json({
        success: false,
        error: 'Version is required'
      });
    }
    
    const { versionStore } = req.app.locals;
    
    versionStore.setLatest(version);
    
    res.json({
      success: true,
      message: `Version ${version} set as latest`,
      data: versionStore.getLatest()
    });
    
  } catch (error) {
    console.error('Set latest error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * DELETE /api/firmware/version/:version
 * 
 * Delete a firmware version
 * Note: Also deletes from GitHub Releases
 */
router.delete('/version/:version', async (req, res) => {
  try {
    const { version } = req.params;
    const { versionStore, githubService } = req.app.locals;
    
    const versionData = versionStore.getVersion(version);
    
    if (!versionData) {
      return res.status(404).json({
        success: false,
        error: `Version ${version} not found`
      });
    }
    
    // Delete from GitHub
    if (versionData.releaseId) {
      await githubService.deleteRelease(versionData.releaseId);
    }
    
    // Delete from store
    versionStore.deleteVersion(version);
    
    res.json({
      success: true,
      message: `Version ${version} deleted successfully`
    });
    
  } catch (error) {
    console.error('Delete version error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

module.exports = router;
