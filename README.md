# Focus Environment Analyzer V1.0 🎓

Sistem Analisis Kelayakan Ruang Belajar Berbasis AIoT dan Generative AI. 
*(Tugas Akhir Program Studi Teknik Informatika - Universitas Nahdlatul Ulama Sunan Giri)*

## 📌 Deskripsi Proyek
Proyek ini adalah purwarupa sistem pemantauan ruang belajar interaktif yang mengintegrasikan *Internet of Things* (IoT) dengan *Large Language Model* (Gemini AI). Sistem ini membaca data lingkungan secara *real-time* dan memberikan rekomendasi solusi untuk meningkatkan fokus dan kenyamanan belajar pengguna.

## 🛠️ Komponen Perangkat Keras
* Mikrokontroler ESP32
* Sensor Suhu & Kelembapan BME280
* Sensor Intensitas Cahaya BH1750
* Sensor Kebisingan Suara MAX4466
* Layar OLED 0.96 inch I2C

## 💻 Struktur Folder
* `ESP32_Code/` : Berisi *source code* (berbahasa C/C++) untuk di-upload ke ESP32 menggunakan Arduino IDE.
* `Web_Dashboard/` : Berisi *source code* antarmuka web (HTML, CSS, JS) yang terhubung dengan Firebase Realtime Database dan API Gemini AI.

## 🚀 Fitur Utama
1. **Arsitektur Dual-Mode:** Indikator kelayakan langsung di layar OLED (Edge Computing) dan analisis mendalam di Web Dashboard.
2. **Generative AI Integration:** Mengubah data angka (suhu, cahaya, suara) menjadi narasi saran yang mudah dipahami menggunakan Gemini AI.

---
*Dikembangkan oleh: Gilang Ilham Alvansyah (2026)*