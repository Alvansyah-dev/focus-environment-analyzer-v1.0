// ==========================================
// 1. KONFIGURASI FIREBASE & GEMINI AI
// ==========================================
const firebaseConfig = {
    // Sesuai dengan URL database ESP32 Anda
    databaseURL: "https://focus-environment-analyzer-default-rtdb.asia-southeast1.firebasedatabase.app"
};

// Inisialisasi Firebase
firebase.initializeApp(firebaseConfig);
const db = firebase.database();

// API Key Gemini (Sesuai dengan yang ada di ESP32)
const GEMINI_API_KEY = "AIzaSyD81R6FULfomVJfFgLyHDCJFwlZ6n0L_Ec";

// Variabel penampung data sensor
let currentSuhu = 0, currentCahaya = 0, currentSuara = 0, currentLembap = 0;
let lastSensorTimestamp = 0;
// ==========================================
// 2. LIVE CLOCK (JAM WAKTU NYATA)
// ==========================================
function updateClock() {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    document.getElementById('clock').innerText = `BOJONEGORO: ${hours}.${minutes} WIB`;
}
setInterval(updateClock, 1000);
updateClock();

// ==========================================
// 3. SETUP GRAFIK (CHART.JS)
// ==========================================
Chart.defaults.font.family = "'Poppins', sans-serif";
Chart.defaults.plugins.tooltip.enabled = false;

// Inisialisasi Grafik Jarum (Gauge Skor)
const ctxGauge = document.getElementById('gaugeChart').getContext('2d');
const gaugeChart = new Chart(ctxGauge, {
    type: 'doughnut',
    data: {
        datasets: [{
            data: [0, 100], 
            backgroundColor: ['#13a886', '#e0e0e0'],
            borderWidth: 0,
            cutout: '75%',
            circumference: 180,
            rotation: 270
        }]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        animation: { animateRotate: true, animateScale: false }
    }
});

// ==========================================
// 4. MENGAMBIL DATA DARI FIREBASE (REAL-TIME)
// ==========================================
const sensorRef = db.ref('sensor');
sensorRef.on('value', (snapshot) => {
    const data = snapshot.val();
    if (data) {
        // Ubah Status Indikator menjadi Online (Hijau)
        document.getElementById('status-dot').style.backgroundColor = '#13a886';
        document.getElementById('status-dot').style.boxShadow = '0 0 8px rgba(19, 168, 134, 0.6)';
        document.getElementById('status-text').innerText = 'STATUS: Alat Terhubung (Live)';

    if(data.analisis_dashboard){
        document.getElementById('ai-text').innerText =
        data.analisis_dashboard;
        }

    if(data.analisis_time){
        document.getElementById('ai-last-update').innerText =
        "Analisis terakhir: " + data.analisis_time;
    }

        // Update nilai variabel global
        currentSuhu = data.suhu;
        currentCahaya = data.cahaya;
        currentSuara = data.kebisingan;
        currentLembap = data.kelembapan;
        const waktuGrafik = new Date().toLocaleTimeString('id-ID');
    updateGrafik(
        waktuGrafik,
        parseFloat(data.suhu),
        parseFloat(data.cahaya),
        parseFloat(data.kebisingan),
        parseFloat(data.kelembapan)
    );
        lastSensorTimestamp = data.timestamp || 0;

        // PEMBULATAN ANGKA DAN PENAMBAHAN SATUAN
        document.getElementById('val-suhu').innerText = parseFloat(data.suhu).toFixed(1) + "°C";
        document.getElementById('val-cahaya').innerText = parseFloat(data.cahaya).toFixed(0) + " Lux";
        document.getElementById('val-suara').innerText = parseFloat(data.kebisingan).toFixed(0) + " dB";
        document.getElementById('val-lembap').innerText = parseFloat(data.kelembapan).toFixed(1) + "%";

        // --- 3. KODE JAM FIREBASE ---
    if (data.timestamp) {
        const waktuAsli = new Date(data.timestamp);
        const jam = waktuAsli.toLocaleTimeString('id-ID'); 
        
        const textJam = document.getElementById('waktu-update');
        if(textJam) textJam.innerText = `Data terbaru diterima dari ESP32 pada jam ${jam}`;
        }
        
        // Update Skor & Grafik Jarum
        let skor = data.skor;
        document.getElementById('skor-value').innerText = skor;
        
        let warnaGauge = '#13a886'; // Hijau (Ideal)
        let teksKategori = "KONDISI IDEAL:";
        let teksPesan = "Selamat Belajar!";

        if (skor < 50) {
            warnaGauge = '#ff3b3b'; // Merah
            teksKategori = "KONDISI BURUK:";
            teksPesan = "Sangat Mengganggu Fokus!";
        } else if (skor < 80) {
            warnaGauge = '#f39c12'; // Kuning/Oranye
            teksKategori = "KONDISI CUKUP:";
            teksPesan = "Ada parameter kurang optimal.";
        }

        document.getElementById('skor-kategori').innerText = teksKategori;
        document.getElementById('skor-pesan').innerText = teksPesan;
        document.getElementById('skor-kategori').style.color = warnaGauge;

        // Render Ulang Jarum Chart
        gaugeChart.data.datasets[0].data = [skor, 100 - skor];
        gaugeChart.data.datasets[0].backgroundColor[0] = warnaGauge;
        gaugeChart.update();

        // Tampilkan pesan AI di web jika sudah ada di Firebase
        if(data.pesan_oled) {
            // document.getElementById('ai-text').innerText = data.pesan_oled;
        }
    }
});

// ==========================================
// 5. MANAJER KECERDASAN BUATAN (GEMINI 3.1 FLASH LITE)
// ==========================================
async function analisaDenganGemini() {
    const sekarang = Date.now();
const umurData = (sekarang - lastSensorTimestamp) / 1000;

if (umurData > 120) {

    document.getElementById('status-dot').style.backgroundColor = '#ff3b3b';

    document.getElementById('status-text').innerText =
        'STATUS: ESP32 OFFLINE';

    document.getElementById('oled-status').innerHTML =
        '🔴 ESP32 Offline<br>🕒 Menampilkan analisis terakhir';

    return;
}

    const statusElement = document.getElementById('oled-status');
    const aiTextElement = document.getElementById('ai-text');

    if (!currentSuhu || isNaN(currentSuhu) || currentSuhu == 0) {
        statusElement.innerText = "Status: Menunggu sinkronisasi angka sensor...";
        return; 
    }

    statusElement.innerText ="Status: Gemini 3.1 Flash Lite sedang menganalisis...";
    statusElement.style.color = "inherit";

    try {
        let t = parseFloat(currentSuhu).toFixed(1);
        let c = parseFloat(currentCahaya).toFixed(0);
        let s = parseFloat(currentSuara).toFixed(0);
        let h = parseFloat(currentLembap).toFixed(1);

        // PROMPT GEMINI 
        const promptText = `
Anda adalah pakar analisis lingkungan belajar.

Standar ideal:

1. Suhu dinyatakan MEMENUHI jika berada pada rentang 20°C sampai 26°C.
2. Cahaya dinyatakan MEMENUHI jika berada pada rentang 300 Lux sampai 500 Lux.
3. Kebisingan dinyatakan MEMENUHI jika kurang dari 45 dB.
4. Kelembapan dinyatakan MEMENUHI jika berada pada rentang 40% sampai 60%.

Tentukan jumlah parameter yang memenuhi standar dan jumlah parameter yang tidak memenuhi standar sebelum membuat analisis.

Data saat ini:

Suhu: ${t}
Cahaya: ${c}
Kebisingan: ${s}
Kelembapan: ${h}

TUGAS:

1. Hitung berapa parameter yang memenuhi standar.
2. Gunakan skor fokus sebagai acuan utama:
   - 100 = sangat kondusif
   - 75 = cukup kondusif
   - 50 = cukup untuk belajar namun perlu perbaikan
   - 25 = kurang kondusif
   - 0 = tidak kondusif

3. Jangan menganggap pengguna tidak bisa fokus hanya karena ada satu parameter buruk.

4. Jika masih ada parameter yang memenuhi standar, sebutkan sebagai kelebihan ruangan.

5. Analisis harus proporsional sesuai jumlah parameter yang memenuhi standar.

ATURAN ANALISIS:

- Jika 4 dari 4 parameter memenuhi standar:
  kondisi sangat ideal untuk fokus belajar.

- Jika 3 dari 4 parameter memenuhi standar:
  kondisi masih baik dan fokus belajar relatif terjaga.

- Jika 2 dari 4 parameter memenuhi standar:
  kondisi cukup, tetapi terdapat faktor yang dapat mengganggu fokus.

- Jika 1 dari 4 parameter memenuhi standar:
  kondisi kurang mendukung proses belajar dan fokus mulai terganggu.

- Jika tidak ada parameter yang memenuhi standar:
  kondisi sangat tidak kondusif untuk belajar.
  
ATURAN OUTPUT:

dashboard:
- 3 kalimat.
- Kalimat 1 = kondisi umum berdasarkan skor fokus.
- Kalimat 2 = parameter yang baik dan parameter yang perlu diperbaiki.
- Kalimat 3 = solusi.

oled:
- Maksimal 80 karakter.
- Kalimat natural.
- Sebutkan kondisi utama dan solusi singkat.

Balas HANYA JSON.

{
  "dashboard":"...",
  "oled":"..."
}
`;
        // MENGGUNAKAN URL GEMINI 3.1 FLASH LITE
        const url = "https://generativelanguage.googleapis.com/v1/models/gemini-3.1-flash-lite:generateContent?key=" + GEMINI_API_KEY;
        
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            // Menghapus pengunci (generationConfig) agar Gemini tidak Error
            body: JSON.stringify({ 
                contents: [{ parts: [{ text: promptText }] }]
            })
        });

        if (!response.ok) throw new Error("API Gemini Limit / Error");

        const data = await response.json();
        
        if(data.candidates && data.candidates.length > 0) {
            let fullText = data.candidates[0].content.parts[0].text;
            
            let webMsg = "";
            let oledMsg = "";

            try {
                // PENDETEKSI CERDAS: Mencari kurung kurawal JSON di dalam jawaban Gemini
                let start = fullText.indexOf('{');
                let end = fullText.lastIndexOf('}');
                
                if (start !== -1 && end !== -1) {
                    // Memotong hanya bagian JSON-nya saja, membuang teks basa-basi Gemini
                    let jsonString = fullText.substring(start, end + 1);
                    let aiData = JSON.parse(jsonString);
                    webMsg = aiData.dashboard;
                    oledMsg = aiData.oled;

                    const now = new Date();
                    const waktuAI = now.toLocaleTimeString('id-ID');

                    db.ref('sensor/analisis_dashboard').set(webMsg);
                    db.ref('sensor/analisis_time').set(waktuAI);
                } else {
                    throw new Error("Gemini tidak membalas dengan JSON");
                }
            } catch (jsonError) {
                // Jika Gemini masih sangat cerewet, kita potong manual dari teks aslinya
                console.warn("Gemini gagal format JSON, menggunakan pembersih manual.");
                webMsg = fullText.replace(/[{}"`]/g, "").replace(/dashboard:/gi, "").replace(/oled:/gi, "").substring(0, 150);
                oledMsg = "Analisis diterima, cek dashboard."; 
            }
            
            // Tampilkan analisis di Dashboard
            aiTextElement.innerText = webMsg;
            statusElement.innerText = "Status: Analisis Selesai.";
            
            // Kirim analisis ke OLED
            db.ref('sensor/pesan_oled').set(oledMsg);
            
            // NYALAKAN LOGO AI DI OLED
            db.ref('sensor/is_ai').set(true); 
        }

    } catch(e) {
        console.warn("Gagal AI Gemini, pakai Lokal:", e);
        
        // MODE CADANGAN LOKAL (Jika internet putus)
        let masalahLokal = [];
        let solusiLokal = [];

        if (currentSuhu > 26) { masalahLokal.push("terlalu panas"); solusiLokal.push("gunakan pendingin ruangan"); }
        if (currentSuara > 45) { masalahLokal.push("bising"); solusiLokal.push("kurangi kebisingan"); }
        if (currentCahaya < 300) { masalahLokal.push("pencahayaan kurang"); solusiLokal.push("nyalakan lampu"); }
        if (currentLembap < 40) { masalahLokal.push("kelembapan rendah"); solusiLokal.push("siapkan air minum"); }
        if (currentLembap > 60) { masalahLokal.push("kelembapan tinggi"); solusiLokal.push("tingkatkan sirkulasi udara"); }

        let webMsg = "";
        let oledMsg = "";

        if (masalahLokal.length === 0) {
            webMsg = "Kondisi ruangan saat ini memenuhi standar ideal untuk belajar. Lingkungan yang kondusif ini akan menjaga kenyamanan dan konsentrasi Anda. Pertahankan kondisi ini untuk hasil belajar yang maksimal.";
            oledMsg = "Lingkungan ideal untuk belajar.";
        } else {
            let teksMasalah = masalahLokal.join(", dan ");
            let teksSolusi = solusiLokal.join(", dan ");
            
            webMsg = `Ruangan ini ${teksMasalah}. Kondisi ini dapat menurunkan konsentrasi dan mengurangi kenyamanan belajar. Segera ${teksSolusi} agar lingkungan lebih kondusif.`;
            
            if (masalahLokal.length === 1) {
                oledMsg = `Ruangan ${masalahLokal[0]}, ${solusiLokal[0]}.`;
            } else {
                oledMsg = `Ruangan ${masalahLokal[0]} dan ${masalahLokal[1]}, perbaiki segera.`;
            }
        }

        aiTextElement.innerText = webMsg;
        statusElement.innerText = "Status: Analisis Selesai (Sistem Lokal)."; 
        db.ref('sensor/pesan_oled').set(oledMsg);
        db.ref('sensor/is_ai').set(false); // Nyalakan logo perisai
    }
}

// FUNGSI UNTUK MODE OFFLINE (Tetap pintar meskipun tanpa internet/limit)
function aktifkanModeOffline() {
    const statusElement = document.getElementById('oled-status');
    const aiTextElement = document.getElementById('ai-text');
    
    // Tampilan peringatan kuning di Dashboard
    statusElement.innerText = "Status: MODE OFFLINE (Analisis Lokal)";
    statusElement.style.color = "orange"; 
    
    // Penjelasan di teks Dashboard
    aiTextElement.innerText = "AI sedang limit. Sistem beralih ke sensor otomatis lokal agar pemantauan tetap berjalan.";
    
    // Logika Analisis Lokal (Agar OLED tetap menampilkan perintah sensor, bukan tulisan "Offline")
    let pesanOled = "Kondisi Stabil"; // Pesan Normal
    if (currentSuhu > 28) {
        pesanOled = "Suhu Panas! Cek AC.";
    } else if (currentSuara > 60) {
        pesanOled = "Bising! Pakai TWS.";
    } else if (currentCahaya < 200) {
        pesanOled = "Gelap! Tambah Lampu.";
    } else if (currentLembap < 40) {
        pesanOled = "Kering! Minum Air.";
    }

    // Kirim pesan analisis lokal ke OLED
    db.ref('sensor/pesan_oled').set(pesanOled);
}

// Analisis tiap 5 menit sekali untuk analisis dengan Gemini
setInterval(analisaDenganGemini, 300000);

// Panggil pertama kali saat web dibuka
setTimeout(analisaDenganGemini, 5000);

// ==========================================
// MANAJER GRAFIK TREND
// ==========================================
// Inisialisasi Grafik Trend Skor Fokus
const ctx = document.getElementById('trendChart').getContext('2d');

const trendChart = new Chart(ctx, {
    type: 'line',
    data: {
        labels: [],
        datasets: [
            {
                label: 'Suhu',
                data: [],
                borderColor: '#ff5722',
                tension: 0.4,
                fill: false
            },
            {
                label: 'Cahaya',
                data: [],
                borderColor: '#f1c40f',
                tension: 0.4,
                fill: false
            },
            {
                label: 'Suara',
                data: [],
                borderColor: '#3498db',
                tension: 0.4,
                fill: false
            },
            {
                label: 'Kelembapan',
                data: [],
                borderColor: '#2ecc71',
                tension: 0.4,
                fill: false
            }
        ]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,

        plugins: {
            legend: {
                display: true,
                position: 'top'
            }
        },

        scales: {
            y: {
                min: 0,
                max: 100,
                title: {
                    display: true,
                    text: 'Persentase Kondisi (%)'
                }
            }
        }
    }
});

// FUNGSI UNTUK MENGGESER GRAFIK SETIAP DATA MASUK
function updateGrafik(waktu, suhu, cahaya, suara, lembap) {

    let suhuNorm = Math.min((suhu / 40) * 100, 100);

    let cahayaNorm = Math.min((cahaya / 500) * 100, 100);

    let suaraNorm = Math.min((suara / 100) * 100, 100);

    let lembapNorm = lembap;

    trendChart.data.labels.push(waktu);

    trendChart.data.datasets[0].data.push(suhuNorm);
    trendChart.data.datasets[1].data.push(cahayaNorm);
    trendChart.data.datasets[2].data.push(suaraNorm);
    trendChart.data.datasets[3].data.push(lembapNorm);

    if (trendChart.data.labels.length > 20) {

        trendChart.data.labels.shift();

        trendChart.data.datasets.forEach(dataset => {
            dataset.data.shift();
        });
    }

    trendChart.update();
}