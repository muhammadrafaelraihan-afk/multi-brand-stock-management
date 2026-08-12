# Multi-Brand Stock Management System (PostgreSQL Edition)

Sistem Manajemen Stok Barang Multi-Brand yang modern, profesional, responsif, dan siap dideploy ke server production. Aplikasi ini dirancang menggunakan arsitektur modular dengan **Node.js (Express)** pada backend, **PostgreSQL** sebagai database relasional, dan **Vanilla HTML/CSS/JS** pada frontend Single Page Application (SPA).

---

## FITUR UTAMA
* **Login & Autentikasi**: Autentikasi berbasis JWT Token yang aman dan disimpan di client.
* **Role-Based Access Control (RBAC)**:
  * **Super Admin**: Memiliki visibilitas penuh ke seluruh brand, manajemen admin, manajemen brand, jenis barang, katalog produk, dan laporan audit terpusat.
  * **Admin Brand**: Dibatasi (quarantine) hanya dapat mengakses brand miliknya (Rikoh -> LOIS, Cece -> Cardinal, Ardi -> Carvil). Hak akses divalidasi ketat di sisi backend.
* **Multi-Brand Scalability**: Super Admin dapat menambah brand baru di masa depan tanpa mengubah struktur database atau program.
* **Dashboard Interaktif**: Statistik stok (Area vs Gudang), charts visualisasi kategori, item menipis, barang habis, dan riwayat transaksi terbaru.
* **Double Stock Location**: Pemisahan pencatatan stok **Area (Toko)** dan **Gudang**. Total stok dihitung otomatis (`Total = Area + Gudang`).
* **Sistem Transaksi Transaksional**:
  * Barang Masuk (ke Gudang)
  * Barang Keluar (dari Area/Gudang)
  * Mutasi Stok (Gudang ⇄ Area)
  * Stock Opname (Audit stok fisik dengan pencatatan selisih)
  * Menggunakan database transactions untuk mencegah inkonsistensi data dan menolak stok bernilai negatif.
* **Integrasi Barcode**:
  * **Kamera Scanner**: Scan langsung menggunakan kamera smartphone/laptop (menggunakan library HTML5-QRCode).
  * **USB Barcode Scanner**: Dukungan interceptor keystroke keyboard berkecepatan tinggi secara global.
  * **Generate Barcode**: Membuat barcode CODE128 untuk produk baru yang dapat diunduh dan dicetak secara instan.
* **Import & Export**: Ekspor riwayat transaksi & katalog ke CSV, serta import batch produk baru dari CSV (PapaParse).

---

## 1. PERSYARATAN PERANGKAT LUNAK (SOFTWARE REQUIREMENTS)
Sebelum menjalankan atau memasang aplikasi, pastikan sistem Anda telah memiliki:
* **Node.js** (Rekomendasi versi LTS, v18 atau v20 ke atas)
* **NPM** (Bawaan Node.js)
* **PostgreSQL** (Service database lokal atau cloud seperti ElephantSQL, Aiven, Koyeb DB, Neon, dll.)
* Web Browser modern (Chrome, Edge, Safari, Firefox)
* Terminal / Command Line Interface (PowerShell, Command Prompt, bash)

---

## 2. PANDUAN INSTALASI & SETUP LOKAL

### Langkah 1: Kloning / Ekstrak Project
Ekstrak berkas source code ke direktori kerja Anda (contoh: `D:\web_stock`).

### Langkah 2: Install Dependensi
Buka terminal di folder project tersebut dan jalankan perintah:
```bash
npm install
```
*Catatan untuk pengguna Windows: Jika PowerShell memblokir script, gunakan perintah `npm.cmd install` atau jalankan terminal sebagai Administrator.*

---

## 3. KONFIGURASI ENVIRONMENT
Duplikat file `.env.example` menjadi `.env` di folder root project:
```bash
cp .env.example .env
```
Isi konfigurasi di dalam file `.env`:
```ini
# Konfigurasi Utama Aplikasi
APP_NAME=MultiBrandStock
APP_ENV=development             # Ubah menjadi 'production' di server production
APP_URL=http://localhost:3000   # URL domain website Anda
PORT=3000                       # Port Express server

# Konfigurasi Database (PostgreSQL)
# Format: postgresql://[user]:[password]@[host]:[port]/[database_name]
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/web_stock

# Konfigurasi Keamanan
SESSION_SECRET=ganti_dengan_secret_kunci_anda_yang_sangat_rahasia_123
JWT_SECRET=ganti_dengan_secret_kunci_anda_yang_sangat_rahasia_123
JWT_EXPIRES_IN=8h
```

---

## 4. DATABASE MIGRATION & SEEDER (DUMMY DATA)

### A. Membuat Database (Lokal)
Pastikan service PostgreSQL berjalan di localhost, dan buat database baru bernama `web_stock`:
```sql
CREATE DATABASE web_stock;
```

### B. Menjalankan Migration (Non-Destruktif)
Untuk membuat seluruh tabel, foreign key, check constraints, dan index tanpa menghapus data jika tabel sudah ada, jalankan:
```bash
npm run db:migrate
```

### C. Menjalankan Seeder (Idempotent)
Untuk memuat data contoh awal (3 Brand, 4 User Admin, Jenis Barang awal, dan 10 produk sampel dengan stok awal), jalankan:
```bash
npm run db:seed
```
*Script seeder ini bersifat aman (idempotent), tidak akan menghapus data yang telah ada atau menduplikasi entri jika dijalankan berulang kali.*

Kredensial login akun demo:
* **Super Admin**: username: `superadmin` | password: `admin123`
* **Admin LOIS**: username: `rikoh` | password: `admin123` (Hanya akses brand LOIS)
* **Admin Cardinal**: username: `cece` | password: `admin123` (Hanya akses brand Cardinal)
* **Admin Carvil**: username: `ardi` | password: `admin123` (Hanya akses brand Carvil)

---

## 5. MENJALANKAN APLIKASI SECARA LOKAL
Untuk menjalankan server secara lokal dalam mode development/lokal:
```bash
npm start
```
Buka peramban (web browser) Anda dan navigasikan ke alamat:
`http://localhost:3000`

---

## 6. PANDUAN DEPLOYMENT KE KOYEB

Aplikasi ini siap di-deploy secara instan ke cloud platform seperti Koyeb.

### Langkah 1: Push ke GitHub
Karena file `.gitignore` telah dikonfigurasi, folder `node_modules` dan file `.env` lokal tidak akan ikut ter-upload. Pustaka kode Anda sepenuhnya aman.

### Langkah 2: Buat PostgreSQL Database di Koyeb
1. Buka dashboard Koyeb Anda dan buat service database **PostgreSQL** baru.
2. Salin baris `Connection string` PostgreSQL yang diberikan.

### Langkah 3: Deploy Service Aplikasi di Koyeb
1. Buat **New Web Service** baru di Koyeb dan hubungkan repository GitHub Anda.
2. Konfigurasikan **Environment Variables** di panel Koyeb:
   * `NODE_ENV=production`
   * `DATABASE_URL=[Masukkan Connection String PostgreSQL Koyeb]`
   * `JWT_SECRET=[String acak panjang rahasia]`
   * `SESSION_SECRET=[String acak panjang rahasia]`
   * `PORT=8000` *(Koyeb akan memetakan lalu lintas HTTPS ke port ini otomatis)*
3. Isi parameter deployment perintah:
   * **Build Command**: `npm install`
   * **Run Command**: `npm run db:migrate && npm start`
4. Deploy! Aplikasi Anda akan online dalam beberapa menit.

*(Untuk mengisi database awal di Koyeb dengan user demo, jalankan `npm run db:seed` satu kali melalui menu Koyeb Run Console).*
