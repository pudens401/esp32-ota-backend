/**
 * ESP32 OTA Admin Panel - Frontend JavaScript
 */

const API_BASE = window.location.origin + '/api';

let currentVersions = [];
let currentDevices = [];

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  checkBackendHealth();
  loadVersions();
  loadDevices();
  
  // Set up event listeners
  document.getElementById('upload-form').addEventListener('submit', handleUpload);
  document.getElementById('refresh-btn').addEventListener('click', loadVersions);
  document.getElementById('refresh-devices-btn').addEventListener('click', loadDevices);
  document.getElementById('trigger-ota-btn').addEventListener('click', handleTriggerOTA);
  document.getElementById('cancel-ota-btn').addEventListener('click', handleCancelOTA);
  
  // Modal controls
  document.getElementById('modal-cancel').addEventListener('click', closeModal);
  
  // Auto-refresh every 30 seconds
  setInterval(() => {
    checkBackendHealth();
    loadDevices();
  }, 30000);
});

/**
 * Check backend health
 */
async function checkBackendHealth() {
  try {
    const response = await fetch(`${API_BASE}/../health`);
    const data = await response.json();
    
    document.getElementById('backend-status').textContent = '● Online';
    document.getElementById('backend-status').className = 'status-badge status-online';
    
    if (data.services.mqtt) {
      document.getElementById('mqtt-status').textContent = '● Connected';
      document.getElementById('mqtt-status').className = 'status-badge status-online';
    } else {
      document.getElementById('mqtt-status').textContent = '● Disconnected';
      document.getElementById('mqtt-status').className = 'status-badge status-offline';
    }
  } catch (error) {
    document.getElementById('backend-status').textContent = '● Offline';
    document.getElementById('backend-status').className = 'status-badge status-offline';
    document.getElementById('mqtt-status').textContent = '● Unknown';
    document.getElementById('mqtt-status').className = 'status-badge status-offline';
  }
}

/**
 * Handle firmware upload
 */
async function handleUpload(event) {
  event.preventDefault();
  
  const fileInput = document.getElementById('firmware-file');
  const versionInput = document.getElementById('version');
  const notesInput = document.getElementById('release-notes');
  const uploadBtn = document.getElementById('upload-btn');
  const progressContainer = document.getElementById('upload-progress');
  const messageDiv = document.getElementById('upload-message');
  
  const file = fileInput.files[0];
  if (!file) {
    showMessage(messageDiv, 'Please select a file', 'error');
    return;
  }
  
  // Validate file size
  if (file.size > 5 * 1024 * 1024) {
    showMessage(messageDiv, 'File size exceeds 5MB limit', 'error');
    return;
  }
  
  // Prepare form data
  const formData = new FormData();
  formData.append('file', file);
  formData.append('version', versionInput.value);
  formData.append('releaseNotes', notesInput.value);
  
  try {
    uploadBtn.disabled = true;
    progressContainer.style.display = 'block';
    messageDiv.textContent = '';
    
    const response = await fetch(`${API_BASE}/firmware/upload`, {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    
    if (data.success) {
      showMessage(messageDiv, `✓ Firmware v${versionInput.value} uploaded successfully!`, 'success');
      
      // Reset form
      document.getElementById('upload-form').reset();
      
      // Reload versions
      await loadVersions();
      
    } else {
      showMessage(messageDiv, `✗ Upload failed: ${data.error}`, 'error');
    }
    
  } catch (error) {
    showMessage(messageDiv, `✗ Upload error: ${error.message}`, 'error');
  } finally {
    uploadBtn.disabled = false;
    progressContainer.style.display = 'none';
  }
}

/**
 * Load firmware versions
 */
async function loadVersions() {
  const container = document.getElementById('versions-container');
  container.innerHTML = '<div class="loading">Loading versions...</div>';
  
  try {
    const response = await fetch(`${API_BASE}/firmware/versions`);
    const data = await response.json();
    
    if (data.success && data.data.length > 0) {
      currentVersions = data.data;
      renderVersions(data.data);
      populateVersionSelect(data.data);
    } else {
      container.innerHTML = '<p class="empty-state">No firmware versions uploaded yet.</p>';
    }
    
  } catch (error) {
    container.innerHTML = `<p class="error">Failed to load versions: ${error.message}</p>`;
  }
}

/**
 * Render version table
 */
function renderVersions(versions) {
  const container = document.getElementById('versions-container');
  
  const table = `
    <table class="versions-table">
      <thead>
        <tr>
          <th>Version</th>
          <th>Size</th>
          <th>SHA-256</th>
          <th>Uploaded</th>
          <th>Status</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${versions.map(v => `
          <tr>
            <td><strong>v${v.version}</strong></td>
            <td>${formatBytes(v.size)}</td>
            <td><code class="hash">${v.sha256.substring(0, 12)}...</code></td>
            <td>${formatDate(v.uploadedAt)}</td>
            <td>
              ${v.isLatest 
                ? '<span class="badge badge-success">Latest</span>' 
                : '<span class="badge badge-secondary">Available</span>'}
            </td>
            <td>
              <div class="button-group">
                ${!v.isLatest 
                  ? `<button class="btn btn-sm btn-primary" onclick="setLatestVersion('${v.version}')">Set Latest</button>`
                  : ''}
                <button class="btn btn-sm btn-secondary" onclick="viewVersion('${v.version}')">View</button>
                ${!v.isLatest 
                  ? `<button class="btn btn-sm btn-danger" onclick="deleteVersion('${v.version}')">Delete</button>`
                  : ''}
              </div>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
  
  container.innerHTML = table;
}

/**
 * Populate version select dropdown
 */
function populateVersionSelect(versions) {
  const select = document.getElementById('ota-version');
  select.innerHTML = '<option value="">Latest version</option>';
  
  versions.forEach(v => {
    const option = document.createElement('option');
    option.value = v.version;
    option.textContent = `v${v.version}${v.isLatest ? ' (Latest)' : ''}`;
    select.appendChild(option);
  });
}

/**
 * Set a version as latest
 */
async function setLatestVersion(version) {
  const confirmed = await showConfirmModal(
    'Set Latest Version',
    `Are you sure you want to set v${version} as the latest version? Devices will receive this version on next update.`
  );
  
  if (!confirmed) return;
  
  try {
    const response = await fetch(`${API_BASE}/firmware/set-latest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version })
    });
    
    const data = await response.json();
    
    if (data.success) {
      await loadVersions();
      alert(`✓ Version ${version} is now the latest`);
    } else {
      alert(`✗ Failed to set latest: ${data.error}`);
    }
    
  } catch (error) {
    alert(`✗ Error: ${error.message}`);
  }
}

/**
 * View version details
 */
function viewVersion(version) {
  const v = currentVersions.find(item => item.version === version);
  if (!v) return;
  
  const details = `
Version: ${v.version}
Size: ${formatBytes(v.size)}
SHA-256: ${v.sha256}
Uploaded: ${formatDate(v.uploadedAt)}
Status: ${v.isLatest ? 'Latest' : 'Available'}
Download URL: ${v.url}

Release Notes:
${v.releaseNotes || 'No release notes provided'}
  `;
  
  alert(details);
}

/**
 * Delete version
 */
async function deleteVersion(version) {
  const confirmed = await showConfirmModal(
    'Delete Version',
    `Are you sure you want to delete v${version}? This will also remove it from GitHub Releases.`
  );
  
  if (!confirmed) return;
  
  try {
    const response = await fetch(`${API_BASE}/firmware/version/${version}`, {
      method: 'DELETE'
    });
    
    const data = await response.json();
    
    if (data.success) {
      await loadVersions();
      alert(`✓ Version ${version} deleted successfully`);
    } else {
      alert(`✗ Failed to delete: ${data.error}`);
    }
    
  } catch (error) {
    alert(`✗ Error: ${error.message}`);
  }
}

/**
 * Load devices
 */
async function loadDevices() {
  const container = document.getElementById('devices-list');
  container.innerHTML = '<div class="loading">Loading devices...</div>';
  
  try {
    const response = await fetch(`${API_BASE}/ota/devices`);
    const data = await response.json();
    
    if (data.success && data.data.length > 0) {
      currentDevices = data.data;
      renderDevices(data.data);
    } else {
      container.innerHTML = '<p class="empty-state">No devices tracked yet.</p>';
    }
    
  } catch (error) {
    container.innerHTML = `<p class="error">Failed to load devices: ${error.message}</p>`;
  }
}

/**
 * Render devices table
 */
function renderDevices(devices) {
  const container = document.getElementById('devices-list');
  
  const table = `
    <table class="devices-table">
      <thead>
        <tr>
          <th>Device ID</th>
          <th>Version</th>
          <th>Status</th>
          <th>Last Seen</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${devices.map(d => `
          <tr>
            <td><strong>${d.deviceId}</strong></td>
            <td>v${d.version}</td>
            <td><span class="badge ${d.status === 'online' ? 'badge-success' : 'badge-secondary'}">${d.status || 'unknown'}</span></td>
            <td>${formatDate(d.lastSeen)}</td>
            <td>
              <button class="btn btn-sm btn-primary" onclick="triggerDeviceOTA('${d.deviceId}')">Update</button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
  
  container.innerHTML = table;
}

/**
 * Trigger OTA for device
 */
async function triggerDeviceOTA(deviceId) {
  document.getElementById('device-id').value = deviceId;
  handleTriggerOTA();
}

/**
 * Handle trigger OTA button
 */
async function handleTriggerOTA() {
  const deviceId = document.getElementById('device-id').value.trim();
  const version = document.getElementById('ota-version').value;
  const messageDiv = document.getElementById('ota-message');
  
  if (!deviceId) {
    showMessage(messageDiv, 'Please enter a device ID', 'error');
    return;
  }
  
  const versionText = version ? `v${version}` : 'latest version';
  const confirmed = await showConfirmModal(
    'Trigger OTA Update',
    `Trigger OTA update for device "${deviceId}" to ${versionText}?`
  );
  
  if (!confirmed) return;
  
  try {
    const response = await fetch(`${API_BASE}/ota/trigger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        deviceId,
        version: version || undefined
      })
    });
    
    const data = await response.json();
    
    if (data.success) {
      showMessage(messageDiv, `✓ OTA update triggered for ${deviceId}`, 'success');
      setTimeout(() => loadDevices(), 2000);
    } else {
      showMessage(messageDiv, `✗ Failed: ${data.error}`, 'error');
    }
    
  } catch (error) {
    showMessage(messageDiv, `✗ Error: ${error.message}`, 'error');
  }
}

/**
 * Handle cancel OTA button
 */
async function handleCancelOTA() {
  const deviceId = document.getElementById('device-id').value.trim();
  const messageDiv = document.getElementById('ota-message');
  
  if (!deviceId) {
    showMessage(messageDiv, 'Please enter a device ID', 'error');
    return;
  }
  
  try {
    const response = await fetch(`${API_BASE}/ota/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId })
    });
    
    const data = await response.json();
    
    if (data.success) {
      showMessage(messageDiv, `✓ OTA cancelled for ${deviceId}`, 'success');
    } else {
      showMessage(messageDiv, `✗ Failed: ${data.error}`, 'error');
    }
    
  } catch (error) {
    showMessage(messageDiv, `✗ Error: ${error.message}`, 'error');
  }
}

/**
 * Show message helper
 */
function showMessage(element, message, type) {
  element.textContent = message;
  element.className = `message message-${type}`;
  element.style.display = 'block';
  
  setTimeout(() => {
    element.style.display = 'none';
  }, 5000);
}

/**
 * Format bytes to human readable
 */
function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

/**
 * Format date to human readable
 */
function formatDate(dateString) {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return date.toLocaleString();
}

/**
 * Show confirmation modal
 */
function showConfirmModal(title, message) {
  return new Promise((resolve) => {
    const modal = document.getElementById('modal');
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-message').textContent = message;
    
    modal.style.display = 'flex';
    
    const confirmBtn = document.getElementById('modal-confirm');
    const cancelBtn = document.getElementById('modal-cancel');
    
    const handleConfirm = () => {
      cleanup();
      resolve(true);
    };
    
    const handleCancel = () => {
      cleanup();
      resolve(false);
    };
    
    const cleanup = () => {
      modal.style.display = 'none';
      confirmBtn.removeEventListener('click', handleConfirm);
      cancelBtn.removeEventListener('click', handleCancel);
    };
    
    confirmBtn.addEventListener('click', handleConfirm);
    cancelBtn.addEventListener('click', handleCancel);
  });
}

/**
 * Close modal
 */
function closeModal() {
  document.getElementById('modal').style.display = 'none';
}
