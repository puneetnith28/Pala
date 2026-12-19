// Copy to secrets.h (gitignored) and fill in. Never commit secrets.h.
#pragma once

#define PALA_WIFI_SSID "your-wifi-name"
#define PALA_WIFI_PASS "your-wifi-password"

// Local development: plain HTTP to the laptop running the Pala API dev server (port 3000).
#define PALA_API_URL "http://192.168.1.10:3000/readings"

// Must match one deviceId:key pair in the API's DEVICE_API_KEYS.
#define PALA_DEVICE_ID "pala-dev-1"
#define PALA_API_KEY "replace-with-a-long-random-key"

// Probe height above ground, recorded with every reading.
#define PALA_HEIGHT_CM 50

// For HTTPS (deployment time), define the PEM root certificate of the API's issuer:
// #define PALA_ROOT_CA "-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----\n"
