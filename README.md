# ESP32 OTA Backend

Production-ready Node.js backend for ESP32 OTA firmware updates.

## Quick Deploy to Render

1. Fork/clone this repository
2. Sign up at [render.com](https://render.com)
3. Create New Web Service
4. Connect your repository
5. Set environment variables (see `.env.example`)
6. Deploy!

## Environment Variables

Copy `.env.example` to `.env` and configure:

```env
GITHUB_TOKEN=your_github_personal_access_token
GITHUB_OWNER=your_github_username
GITHUB_REPO=esp32-firmware-releases
MQTT_BROKER=mqtt://your-broker.com:1883
MQTT_USERNAME=your_mqtt_user
MQTT_PASSWORD=your_mqtt_pass
```

## Local Development

```bash
npm install
npm run dev
```

Open: http://localhost:3000

## API Endpoints

- `GET /health` - Health check
- `POST /api/firmware/upload` - Upload firmware
- `GET /api/firmware/versions` - List versions
- `GET /api/ota/metadata` - Get OTA metadata for ESP32
- `POST /api/ota/trigger` - Trigger OTA update via MQTT

## Admin UI

Access at root URL: `https://your-app.onrender.com`

Features:
- Upload firmware binaries
- Manage versions
- Trigger OTA updates
- Monitor devices

## License

MIT
