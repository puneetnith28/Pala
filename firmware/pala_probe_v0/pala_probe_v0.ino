// Pala probe v0: read a DS18B20 once per second and print raw and median-of-three values.
// Purpose: prove the probe and wiring work before networking is added.
// Board: ESP32. Libraries: OneWire, DallasTemperature. Wiring: docs/HARDWARE.md.

#include <OneWire.h>
#include <DallasTemperature.h>

static const int ONE_WIRE_PIN = 4;             // DATA, with a 4.7k pull-up to 3.3 V
static const float POWER_ON_DEFAULT_C = 85.0f; // DS18B20 reset value, never a real reading here
static const unsigned long SAMPLE_INTERVAL_MS = 1000;  // >= 750 ms conversion at 12-bit

OneWire oneWire(ONE_WIRE_PIN);
DallasTemperature sensors(&oneWire);

float window[3];
int windowCount = 0;

// Returns true and writes tempC only for a plausible reading.
bool readProbe(float &tempC) {
  sensors.requestTemperatures();  // blocks until conversion completes
  const float t = sensors.getTempCByIndex(0);
  if (t == DEVICE_DISCONNECTED_C) return false;  // -127: probe not found or wiring fault
  if (t == POWER_ON_DEFAULT_C) return false;     // conversion not ready / power glitch
  if (t < -40.0f || t > 60.0f) return false;     // outside the plausible range
  tempC = t;
  return true;
}

float medianOfThree(float a, float b, float c) {
  if ((a <= b && b <= c) || (c <= b && b <= a)) return b;
  if ((b <= a && a <= c) || (c <= a && a <= b)) return a;
  return c;
}

void setup() {
  Serial.begin(115200);
  sensors.begin();
  sensors.setResolution(12);
  Serial.printf("pala-probe-v0 devices=%d\n", sensors.getDeviceCount());
}

void loop() {
  float t;
  if (readProbe(t)) {
    window[windowCount % 3] = t;
    windowCount++;
    if (windowCount >= 3) {
      Serial.printf("raw=%.2f median3=%.2f\n", t, medianOfThree(window[0], window[1], window[2]));
    } else {
      Serial.printf("raw=%.2f\n", t);
    }
  } else {
    Serial.println("invalid reading discarded");
  }
  delay(SAMPLE_INTERVAL_MS);
}
