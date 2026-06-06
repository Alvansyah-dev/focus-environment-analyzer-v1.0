#include <Wire.h>
#include <WiFi.h>
#include <WiFiManager.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_BME280.h>
#include <BH1750.h>
#include <Firebase_ESP_Client.h>
#include "addons/TokenHelper.h"
#include "addons/RTDBHelper.h"

// ==========================================
// KONFIGURASI FIREBASE & PIN
// ==========================================
#define API_KEY "AIzaSyB0L2z1i14Yq8dVfxZQd_1K0G30ihSNGB0"
#define DATABASE_URL "focus-environment-analyzer-default-rtdb.asia-southeast1.firebasedatabase.app"

const int ledMerah = 25;   
const int ledKuning = 26;  
const int micPin = 34;     

FirebaseData fbdo;
FirebaseAuth auth;
FirebaseConfig config;
Adafruit_SSD1306 display(128, 64, &Wire, -1);
Adafruit_BME280 bme;
BH1750 lightMeter;
bool bmeStatus = false;

// --- VARIABEL WIFIMANAGER ---
WiFiManager wm;
bool hotspotAktif = false;
unsigned long waktuHotspotMulai = 0;
unsigned long intervalKirim = 10000;
unsigned long prevMillis = 0;
bool updatePertama = true; 
unsigned long lastWifiCheck = 0; // Untuk cek reconnect WiFi

// ==========================================
// DATA GAMBAR LOGO 16x16 PIXEL
// ==========================================
const unsigned char logo_gemini[] PROGMEM = {
  0x01, 0x80, 0x01, 0x80, 0x03, 0xc0, 0x03, 0xc0, 
  0x07, 0xe0, 0x0f, 0xf0, 0x3f, 0xfc, 0x7f, 0xfe, 
  0x7f, 0xfe, 0x3f, 0xfc, 0x0f, 0xf0, 0x07, 0xe0, 
  0x03, 0xc0, 0x03, 0xc0, 0x01, 0x80, 0x01, 0x80
};

const unsigned char logo_sni[] PROGMEM = {
  0xff, 0xff, 0xff, 0xff, 0xc0, 0x03, 0xc0, 0x03, 
  0xc0, 0x03, 0xc0, 0x03, 0xc0, 0x03, 0x60, 0x06, 
  0x60, 0x06, 0x30, 0x0c, 0x30, 0x0c, 0x18, 0x18, 
  0x18, 0x18, 0x0c, 0x30, 0x06, 0x60, 0x03, 0xc0
};

void tampilkanTeksRapi(String text) {
  int lineLen = 0;
  String word = "";
  for (int i = 0; i <= text.length(); i++) {
    char c = (i < text.length()) ? text[i] : ' ';
    if (c == ' ') {
      if (word.length() > 0) {
        if (lineLen + word.length() > 21) {
          display.println(); 
          lineLen = 0;
        }
        display.print(word);
        display.print(" ");
        lineLen += word.length() + 1;
        word = "";
      }
    } else {
      word += c;
    }
  }
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);

  pinMode(ledMerah, OUTPUT);
  pinMode(ledKuning, OUTPUT);
  digitalWrite(ledMerah, HIGH); 
  digitalWrite(ledKuning, LOW);

  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  display.setTextColor(WHITE);

  // AGAR ESP32 BERUSAHA RECONNECT OTOMATIS JIKA WIFI PUTUS
  WiFi.setAutoReconnect(true);

  int animDot = 0;
  unsigned long startAnim = millis();
  WiFi.begin(); 
  
  while (WiFi.status() != WL_CONNECTED && (millis() - startAnim < 5000)) {
    display.clearDisplay();
    display.setTextSize(1);
    display.setCursor(0, 0);
    display.println("Sistem Focus");
    display.println("Environment");
    display.println("Analyzer Ready");
    display.setCursor(0, 45);
    display.print("Mencari Koneksi");
    for(int i=0; i<animDot; i++) display.print(".");
    display.display();
    animDot++;
    if(animDot > 3) animDot = 0;
    delay(400); 
  }

  wm.setConfigPortalBlocking(false); 
  
  if (WiFi.status() != WL_CONNECTED) {
    hotspotAktif = true;
    waktuHotspotMulai = millis();
    wm.startConfigPortal("Focus_Environment_Analyzer"); 
    
    display.clearDisplay();
    display.setCursor(0, 0);
    display.println("WiFi Tdk Ditemukan!");
    display.println("Hotspot Terbuka:");
    display.println("Focus_Environment_Analyzer");
    display.display();
    delay(3500); 
  }

  if (bme.begin(0x76) || bme.begin(0x77)) bmeStatus = true;
  lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);

  config.api_key = API_KEY;
  config.database_url = DATABASE_URL;
  config.signer.test_mode = true;
  fbdo.setBSSLBufferSize(4096, 1024);
  Firebase.reconnectWiFi(true);
  Firebase.begin(&config, &auth);
}

void loop() {
  // 1. CEK HOTSPOT WIFIMANAGER
  if (hotspotAktif) {
    wm.process(); 
    if (WiFi.status() == WL_CONNECTED || (millis() - waktuHotspotMulai > 120000)) {
      wm.stopConfigPortal();   
      WiFi.mode(WIFI_STA);     
      hotspotAktif = false;    
    }
  }

  // 2. SISTEM RECONNECT WIFI OTOMATIS (Jika Hotspot HP dimatikan lalu dinyalakan lagi)
  if (WiFi.status() != WL_CONNECTED && !hotspotAktif) {
    if (millis() - lastWifiCheck > 10000) { // Cek setiap 10 detik
      WiFi.disconnect();
      WiFi.reconnect();
      lastWifiCheck = millis();
    }
  }

  // 3. STATUS INTERNET & FIREBASE
  bool isOnline = (WiFi.status() == WL_CONNECTED);
  
  if (millis() - prevMillis >= intervalKirim || updatePertama) {
    prevMillis = millis();
    updatePertama = false;
    
    float suhu = bmeStatus ? bme.readTemperature() : 0.0;
    float lembap = bmeStatus ? bme.readHumidity() : 0.0;
    float cahaya = lightMeter.readLightLevel();
    
    unsigned long startMillis = millis();
    unsigned int signalMax = 0, signalMin = 4095;
    while (millis() - startMillis < 150) { 
      int sample = analogRead(micPin);
      if (sample < 4095) {
        if (sample > signalMax) signalMax = sample;
        if (sample < signalMin) signalMin = sample;
      }
    }
    int suara_dB = map((signalMax - signalMin), 0, 4095, 30, 100); 

    int skor = 0, masalah = 0;
    String paramBuruk = "", solusi = "";

    // LOGIKA OFFLINE/LOKAL ESP32
    if (suara_dB <= 45) { skor += 25; } else { paramBuruk += "Bising"; solusi += "Pakai TWS. "; masalah++; }
    if (suhu >= 20 && suhu <= 26) { skor += 25; } else { if(masalah>0) paramBuruk += ","; paramBuruk += "Suhu"; solusi += "Cek AC. "; masalah++; }
    if (cahaya >= 300 && cahaya <= 500) { skor += 25; } else { if(masalah>0) paramBuruk += ","; paramBuruk += "Cahaya"; solusi += "Cek Lampu. "; masalah++; }
    if (lembap >= 40 && lembap <= 60) { skor += 25; }

// ==========================================
// ANALISIS LOKAL FUSION SENSOR (MODE OFFLINE)
// ==========================================

String solusiOLED = "";

// Banyak masalah -> solusi umum agar tetap muat OLED
if (masalah >= 3) {

  solusiOLED = "Perbaiki kondisi ruangan.";

}

// Dua masalah yang sering terjadi
else if (cahaya < 300 && suara_dB > 45) {

  solusiOLED = "Kurangi kebisingan,tambah cahaya.";

}
else if ((suhu < 20 || suhu > 26) &&
         (lembap < 40 || lembap > 60)) {

  solusiOLED = "Atur suhu atau pendingin.";

}

// Satu masalah
else if (cahaya < 300) {

  solusiOLED = "Tambahkan pencahayaan.";

}
else if (suara_dB > 45) {

  solusiOLED = "Kurangi kebisingan.";

}
else if (suhu < 20 || suhu > 26) {

  solusiOLED = "Atur suhu ruangan.";

}
else if (lembap < 40 || lembap > 60) {

  solusiOLED = "Tingkatkan ventilasi.";

}

String analisisLokal = "";

if (skor == 100) {

  analisisLokal =
  "Sangat kondusif untuk belajar.";

}
else if (skor == 75) {

  analisisLokal =
  "Cukup kondusif. " + solusiOLED;

}
else if (skor == 50) {

  analisisLokal =
  "Kurang optimal. " + solusiOLED;

}
else if (skor == 25) {

  analisisLokal =
  "Kurang kondusif. " + solusiOLED;

}
else {

  analisisLokal =
  "Tidak kondusif. Lakukan penyesuaian menyeluruh.";

}

String teksTampil = analisisLokal;

    bool pakaiAI = false; // Default: Pakai Logo Perisai (SNI)

    // 4. JIKA TERKONEKSI INTERNET & FIREBASE SIAP
    if (isOnline && Firebase.ready()) {
      digitalWrite(ledKuning, HIGH); 
      
      // Kirim Data
      Firebase.RTDB.setInt(&fbdo, "sensor/skor", skor);
      Firebase.RTDB.setFloat(&fbdo, "sensor/suhu", suhu);
      Firebase.RTDB.setFloat(&fbdo, "sensor/kelembapan", lembap);
      Firebase.RTDB.setFloat(&fbdo, "sensor/cahaya", cahaya);
      Firebase.RTDB.setInt(&fbdo, "sensor/kebisingan", suara_dB);
      Firebase.RTDB.setTimestamp(&fbdo, "sensor/timestamp");

      // Ambil Pesan OLED
      if (Firebase.RTDB.getString(&fbdo, "sensor/pesan_oled")) {
        String pesanData = fbdo.stringData();
        if (pesanData != "" && pesanData != "null") {
          teksTampil = pesanData;
        }
      }

      // CEK STATUS LOGO AI (Membaca flag dari JavaScript web Anda)
      if (Firebase.RTDB.getBool(&fbdo, "sensor/is_ai")) {
        pakaiAI = fbdo.boolData(); // Jika AI sukses, pakaiAI = true (Logo Bintang Gemini)
      }
      
    } else {

  digitalWrite(ledKuning, LOW);

  // Kembali ke mode analisis lokal ESP32
  pakaiAI = false;

  teksTampil = analisisLokal;
}

    // 5. TAMPILKAN KE OLED
    display.clearDisplay();
    display.setTextSize(1);
    
    if (pakaiAI) {
      display.drawBitmap(56, 0, logo_gemini, 16, 16, WHITE); // Menampilkan Bintang AI
    } else {
      display.drawBitmap(56, 0, logo_sni, 16, 16, WHITE);    // Menampilkan Perisai
    }
    
    display.drawLine(0, 18, 128, 18, WHITE);
    display.setCursor(0, 22);
    tampilkanTeksRapi(teksTampil);
    display.display();
  }
}