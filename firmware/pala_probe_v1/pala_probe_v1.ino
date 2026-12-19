// Pala probe v1: DS18B20 reading every minute, NTP-synced UTC timestamps, POST to the Pala API,
// and an in-RAM ring buffer that resends readings in order after a Wi-Fi outage.
// Board: ESP32. Libraries: OneWire, DallasTemperature. Configuration: secrets.h.

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <time.h>
#include "secrets.h"

static const char *FW_VERSION = "1.0.0";
static const int ONE_WIRE_PIN = 4;
static const float POWER_ON_DEFAULT_C = 85.0f;
static const unsigned long SAMPLE_INTERVAL_MS = 60UL * 1000UL;
static const unsigned long HTTP_TIMEOUT_MS = 5000;
static const unsigned long BACKOFF_MIN_MS = 2000;
static const unsigned long BACKOFF_MAX_MS = 5UL * 60UL * 1000UL;
static const time_t MIN_VALID_EPOCH = 1735689600;  // 2025-01-01T00:00:00Z: clock is synced
static const int BUFFER_CAPACITY = 360;            // six hours at one reading per minute

struct Sample {
  uint32_t seq;
  time_t ts;
  float tempC;
};

OneWire oneWire(ONE_WIRE_PIN);
DallasTemperature sensors(&oneWire);

Sample ring[BUFFER_CAPACITY];
int ringHead = 0;   // index of the oldest sample
int ringCount = 0;
uint32_t nextSeq = 0;
unsigned long lastSampleMs = 0;
unsigned long nextSendMs = 0;
unsigned long backoffMs = BACKOFF_MIN_MS;
bool firstSample = true;

// ---------- probe ----------

bool readOnce(float &tempC) {
  sensors.requestTemperatures();
  const float t = sensors.getTempCByIndex(0);
  if (t == DEVICE_DISCONNECTED_C || t == POWER_ON_DEFAULT_C) return false;
  if (t < -40.0f || t > 60.0f) return false;
  tempC = t;
  return true;
}

// Median of up to three valid conversions; false when none is valid.
bool readProbe(float &tempC) {
  float v[3];
  int n = 0;
  for (int i = 0; i < 3; i++) {
    float t;
    if (readOnce(t)) v[n++] = t;
  }
  if (n == 0) return false;
  if (n == 1) { tempC = v[0]; return true; }
  if (n == 2) { tempC = (v[0] + v[1]) / 2.0f; return true; }
  const float a = v[0], b = v[1], c = v[2];
  tempC = (a > b) ? ((b > c) ? b : (a > c ? c : a)) : ((a > c) ? a : (b > c ? c : b));
  return true;
}

// ---------- ring buffer ----------

void pushSample(const Sample &s) {
  if (ringCount == BUFFER_CAPACITY) {
    ringHead = (ringHead + 1) % BUFFER_CAPACITY;  // drop the oldest to make room
    ringCount--;
    Serial.println("buffer full: oldest reading dropped");
  }
  ring[(ringHead + ringCount) % BUFFER_CAPACITY] = s;
  ringCount++;
}

void popOldest() {
  ringHead = (ringHead + 1) % BUFFER_CAPACITY;
  ringCount--;
}

// ---------- network ----------

bool clockSynced() { return time(nullptr) >= MIN_VALID_EPOCH; }

void formatUtc(time_t ts, char *out, size_t len) {
  struct tm tmUtc;
  gmtime_r(&ts, &tmUtc);
  strftime(out, len, "%Y-%m-%dT%H:%M:%SZ", &tmUtc);
}

// Returns the HTTP status, or a negative value on a transport error.
int postSample(const Sample &s) {
  char ts[24];
  formatUtc(s.ts, ts, sizeof(ts));
  char body[256];
  snprintf(body, sizeof(body),
           "{\"v\":1,\"deviceId\":\"%s\",\"ts\":\"%s\",\"seq\":%lu,\"tempC\":%.2f,"
           "\"heightCm\":%d,\"fwVersion\":\"%s\",\"source\":\"sensor\",\"quality\":[]}",
           PALA_DEVICE_ID, ts, (unsigned long)s.seq, s.tempC, PALA_HEIGHT_CM, FW_VERSION);

  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  bool begun;
#ifdef PALA_ROOT_CA
  WiFiClientSecure secureClient;
  secureClient.setCACert(PALA_ROOT_CA);
  begun = http.begin(secureClient, PALA_API_URL);
#else
  WiFiClient plainClient;
  begun = http.begin(plainClient, PALA_API_URL);
#endif
  if (!begun) return -1;
  http.addHeader("content-type", "application/json");
  http.addHeader("x-api-key", PALA_API_KEY);
  const int status = http.POST(reinterpret_cast<uint8_t *>(body), strlen(body));
  http.end();
  return status;
}

// Sends buffered samples oldest-first; stops at the first retryable failure.
void flushBuffer() {
  if (ringCount == 0 || WiFi.status() != WL_CONNECTED || millis() < nextSendMs) return;
  while (ringCount > 0) {
    const int status = postSample(ring[ringHead]);
    if (status == 200 || status == 202) {         // stored, or already stored (duplicate)
      popOldest();
      backoffMs = BACKOFF_MIN_MS;
      continue;
    }
    if (status == 400) {                           // rejected payload: retrying cannot help
      Serial.printf("reading seq=%lu rejected (400), dropped\n", (unsigned long)ring[ringHead].seq);
      popOldest();
      continue;
    }
    // 401 (key mismatch), 429, 5xx or transport error: keep the sample and back off.
    Serial.printf("send failed status=%d, retry in %lu ms\n", status, backoffMs);
    nextSendMs = millis() + backoffMs;
    backoffMs = min(backoffMs * 2, BACKOFF_MAX_MS);
    return;
  }
}

// ---------- main ----------

void setup() {
  Serial.begin(115200);
  sensors.begin();
  sensors.setResolution(12);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(PALA_WIFI_SSID, PALA_WIFI_PASS);
  configTime(0, 0, "pool.ntp.org", "time.google.com");  // UTC; timestamps are always UTC
  Serial.printf("pala-probe-v1 fw=%s device=%s\n", FW_VERSION, PALA_DEVICE_ID);
}

void loop() {
  const unsigned long now = millis();
  // Never sample before NTP sync: a wrong clock corrupts every cooling-curve fit.
  if (clockSynced() && (firstSample || now - lastSampleMs >= SAMPLE_INTERVAL_MS)) {
    firstSample = false;
    lastSampleMs = now;
    float t;
    if (readProbe(t)) {
      pushSample({nextSeq++, time(nullptr), t});
    } else {
      Serial.println("no valid probe reading this minute");
    }
  }
  flushBuffer();
  delay(200);
}
