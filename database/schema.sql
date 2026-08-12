-- Create Brands Table
CREATE TABLE IF NOT EXISTS brands (
  id_brand SERIAL PRIMARY KEY,
  nama_brand VARCHAR(255) UNIQUE NOT NULL,
  logo TEXT,
  deskripsi TEXT,
  status VARCHAR(50) DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create Users Table
CREATE TABLE IF NOT EXISTS users (
  id_user SERIAL PRIMARY KEY,
  id_brand INTEGER REFERENCES brands(id_brand) ON DELETE SET NULL,
  nama VARCHAR(255) NOT NULL,
  username VARCHAR(255) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  role VARCHAR(50) CHECK(role IN ('super_admin', 'admin_brand')) NOT NULL,
  status VARCHAR(50) DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create Jenis Barang Table
CREATE TABLE IF NOT EXISTS jenis_barang (
  id_jenis SERIAL PRIMARY KEY,
  id_brand INTEGER REFERENCES brands(id_brand) ON DELETE CASCADE,
  nama_jenis VARCHAR(255) NOT NULL,
  status VARCHAR(50) DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(id_brand, nama_jenis)
);

-- Create Barang Table (Catalog, no id_jenis here to avoid duplication)
CREATE TABLE IF NOT EXISTS barang (
  id_barang SERIAL PRIMARY KEY,
  id_brand INTEGER REFERENCES brands(id_brand) ON DELETE CASCADE,
  artikel VARCHAR(255) NOT NULL,
  kode_barang VARCHAR(255) NOT NULL,
  barcode VARCHAR(255) UNIQUE NOT NULL,
  nama_barang VARCHAR(255) NOT NULL,
  kategori VARCHAR(255) NOT NULL,
  ukuran VARCHAR(255) NOT NULL,
  satuan VARCHAR(255) NOT NULL,
  stok_minimum INTEGER DEFAULT 0,
  status VARCHAR(50) DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(id_brand, kode_barang)
);

-- Create Stok Table (Stock unique to item, jenis, and location combination)
CREATE TABLE IF NOT EXISTS stok (
  id_stok SERIAL PRIMARY KEY,
  id_barang INTEGER REFERENCES barang(id_barang) ON DELETE CASCADE,
  id_jenis INTEGER REFERENCES jenis_barang(id_jenis) ON DELETE CASCADE,
  lokasi VARCHAR(50) CHECK(lokasi IN ('area', 'gudang')) NOT NULL,
  jumlah_stok INTEGER DEFAULT 0 CHECK(jumlah_stok >= 0),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(id_barang, id_jenis, lokasi)
);

-- Create Transaksi Table (Audit logs)
CREATE TABLE  IF NOT EXISTS transaksi (
  id_transaksi SERIAL PRIMARY KEY,
  id_barang INTEGER REFERENCES barang(id_barang) ON DELETE CASCADE,
  id_brand INTEGER REFERENCES brands(id_brand) ON DELETE CASCADE,
  id_user INTEGER REFERENCES users(id_user) ON DELETE SET NULL,
  id_jenis INTEGER REFERENCES jenis_barang(id_jenis) ON DELETE CASCADE,
  jenis_transaksi VARCHAR(50) NOT NULL,
  lokasi_asal VARCHAR(50),
  lokasi_tujuan VARCHAR(50),
  jumlah INTEGER NOT NULL CHECK(jumlah >= 0),
  stok_sebelum INTEGER NOT NULL,
  stok_sesudah INTEGER NOT NULL,
  keterangan TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create Stock Opname Table
CREATE TABLE IF NOT EXISTS stock_opname (
  id_opname SERIAL PRIMARY KEY,
  id_barang INTEGER REFERENCES barang(id_barang) ON DELETE CASCADE,
  id_brand INTEGER REFERENCES brands(id_brand) ON DELETE CASCADE,
  id_user INTEGER REFERENCES users(id_user) ON DELETE SET NULL,
  id_jenis INTEGER REFERENCES jenis_barang(id_jenis) ON DELETE CASCADE,
  lokasi VARCHAR(50) CHECK(lokasi IN ('area', 'gudang')) NOT NULL,
  stok_sistem INTEGER NOT NULL,
  stok_fisik INTEGER NOT NULL CHECK(stok_fisik >= 0),
  selisih INTEGER NOT NULL,
  alasan TEXT NOT NULL,
  status VARCHAR(50) DEFAULT 'approved',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for search and aggregation optimization
CREATE INDEX IF NOT EXISTS idx_barang_barcode ON barang(barcode);
CREATE INDEX IF NOT EXISTS idx_barang_kode ON barang(kode_barang);
CREATE INDEX IF NOT EXISTS idx_stok_lookup ON stok(id_barang, id_jenis, lokasi);
CREATE INDEX IF NOT EXISTS idx_transaksi_lookup ON transaksi(id_brand, created_at);
