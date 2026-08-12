const bcrypt = require('bcryptjs');
const { run, query, get, transaction } = require('../config/db');

async function seed() {
  console.log('Starting idempotent PostgreSQL database seeding...');

  try {
    const hashedPassword = bcrypt.hashSync('admin123', 10);

    // Helper to find or insert a brand
    async function getOrInsertBrand(nama, logo, desc) {
      const existing = await get('SELECT id_brand FROM brands WHERE LOWER(nama_brand) = ?', [nama.toLowerCase()]);
      if (existing) {
        return existing.id_brand;
      }
      const inserted = await run(
        'INSERT INTO brands (nama_brand, logo, deskripsi, status) VALUES (?, ?, ?, ?) RETURNING id_brand',
        [nama, logo, desc, 'active']
      );
      return inserted.rows[0].id_brand;
    }

    // Helper to insert user if not exists
    async function insertUserIfNotExists(id_brand, nama, username, email, password, role) {
      const existing = await get('SELECT id_user FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?', [username.toLowerCase(), email.toLowerCase()]);
      if (existing) return existing.id_user;
      
      const inserted = await run(
        'INSERT INTO users (id_brand, nama, username, email, password, role, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) RETURNING id_user',
        [id_brand, nama, username, email, password, role, 'active']
      );
      return inserted.rows[0].id_user;
    }

    // Helper to find or insert a jenis_barang
    async function getOrInsertJenis(id_brand, nama) {
      const existing = await get('SELECT id_jenis FROM jenis_barang WHERE id_brand = ? AND LOWER(nama_jenis) = ?', [id_brand, nama.toLowerCase()]);
      if (existing) {
        return existing.id_jenis;
      }
      const inserted = await run(
        'INSERT INTO jenis_barang (id_brand, nama_jenis, status) VALUES (?, ?, ?) RETURNING id_jenis',
        [id_brand, nama, 'active']
      );
      return inserted.rows[0].id_jenis;
    }

    // Helper to seed a product and its initial stocks
    async function seedProduct(p, idSuperUser) {
      const existing = await get('SELECT id_barang FROM barang WHERE barcode = ? OR (id_brand = ? AND LOWER(kode_barang) = ?)', [p.barcode, p.id_brand, p.kode_barang.toLowerCase()]);
      
      let id_barang;
      if (existing) {
        id_barang = existing.id_barang;
      } else {
        const prod = await run(
          `INSERT INTO barang 
          (id_brand, artikel, kode_barang, barcode, nama_barang, kategori, ukuran, satuan, stok_minimum, status) 
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id_barang`,
          [p.id_brand, p.artikel, p.kode_barang, p.barcode, p.nama_barang, p.kategori, p.ukuran, p.satuan, p.stok_minimum, 'active']
        );
        id_barang = prod.rows[0].id_barang;
      }

      // Check and seed Area Stock
      const stockArea = await get('SELECT id_stok FROM stok WHERE id_barang = ? AND id_jenis = ? AND lokasi = ?', [id_barang, p.id_jenis, 'area']);
      if (!stockArea) {
        await run('INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok) VALUES (?, ?, ?, ?)', [id_barang, p.id_jenis, 'area', p.stok_area]);
        await run(
          `INSERT INTO transaksi 
           (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
           VALUES (?, ?, ?, ?, 'stok_awal', null, 'area', ?, 0, ?, ?)`,
          [id_barang, p.id_brand, idSuperUser, p.id_jenis, p.stok_area, p.stok_area, 'Stok Awal Area (System Seeding)']
        );
      }

      // Check and seed Gudang Stock
      const stockGudang = await get('SELECT id_stok FROM stok WHERE id_barang = ? AND id_jenis = ? AND lokasi = ?', [id_barang, p.id_jenis, 'gudang']);
      if (!stockGudang) {
        await run('INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok) VALUES (?, ?, ?, ?)', [id_barang, p.id_jenis, 'gudang', p.stok_gudang]);
        await run(
          `INSERT INTO transaksi 
           (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
           VALUES (?, ?, ?, ?, 'stok_awal', null, 'gudang', ?, 0, ?, ?)`,
          [id_barang, p.id_brand, idSuperUser, p.id_jenis, p.stok_gudang, p.stok_gudang, 'Stok Awal Gudang (System Seeding)']
        );
      }
    }

    await transaction(async () => {
      // 1. Get or Insert Brands
      console.log('Seeding brands...');
      const idLois = await getOrInsertBrand('LOIS', 'https://placehold.co/100x100?text=LOIS', 'Brand Jeans and Casual Wear');
      const idCardinal = await getOrInsertBrand('Cardinal', 'https://placehold.co/100x100?text=Cardinal', 'Brand Casual and Formal wear');
      const idCarvil = await getOrInsertBrand('Carvil', 'https://placehold.co/100x100?text=Carvil', 'Brand Footwear and Apparel');

      // 2. Get or Insert Users
      console.log('Seeding users...');
      const idSuperUser = await insertUserIfNotExists(null, 'Super Admin', 'superadmin', 'superadmin@example.com', hashedPassword, 'super_admin');
      await insertUserIfNotExists(idLois, 'Rikoh', 'rikoh', 'rikoh@lois.com', hashedPassword, 'admin_brand');
      await insertUserIfNotExists(idCardinal, 'Cece', 'cece', 'cece@cardinal.com', hashedPassword, 'admin_brand');
      await insertUserIfNotExists(idCarvil, 'Ardi', 'ardi', 'ardi@carvil.com', hashedPassword, 'admin_brand');

      // 3. Get or Insert Jenis Barang
      console.log('Seeding jenis barang...');
      const idLoisKonter = await getOrInsertJenis(idLois, 'Konter');
      const idLoisOB = await getOrInsertJenis(idLois, 'OB');
      const idCardinalUmum = await getOrInsertJenis(idCardinal, 'Umum');
      const idCardinalEks = await getOrInsertJenis(idCardinal, 'Eksklusif');
      const idCarvilRetail = await getOrInsertJenis(idCarvil, 'Retail');
      const idCarvilGrosir = await getOrInsertJenis(idCarvil, 'Grosir');

      // 4. Seed Products
      console.log('Seeding products...');
      const dummyProducts = [
        // LOIS (4 products)
        {
          id_brand: idLois,
          id_jenis: idLoisKonter,
          artikel: 'A001',
          kode_barang: 'L001',
          barcode: '8991234567890',
          nama_barang: 'Kemeja Slim Fit Denim',
          kategori: 'Kemeja',
          ukuran: 'M',
          satuan: 'PCS',
          stok_minimum: 5,
          stok_area: 12,
          stok_gudang: 25
        },
        {
          id_brand: idLois,
          id_jenis: idLoisOB,
          artikel: 'A002',
          kode_barang: 'L002',
          barcode: '8991234567891',
          nama_barang: 'Kaos Polos Cotton 30s',
          kategori: 'Kaos',
          ukuran: 'L',
          satuan: 'PCS',
          stok_minimum: 5,
          stok_area: 8,
          stok_gudang: 15
        },
        {
          id_brand: idLois,
          id_jenis: idLoisKonter,
          artikel: 'A003',
          kode_barang: 'L003',
          barcode: '8991234567892',
          nama_barang: 'Celana Jeans Slim Fit',
          kategori: 'Celana Panjang',
          ukuran: '32',
          satuan: 'PCS',
          stok_minimum: 5,
          stok_area: 15,
          stok_gudang: 30
        },
        {
          id_brand: idLois,
          id_jenis: idLoisOB,
          artikel: 'A004',
          kode_barang: 'L004',
          barcode: '8991234567893',
          nama_barang: 'Jaket Bomber Lois Windproof',
          kategori: 'Jaket',
          ukuran: 'XL',
          satuan: 'PCS',
          stok_minimum: 3,
          stok_area: 4,
          stok_gudang: 10
        },
        // Cardinal (3 products)
        {
          id_brand: idCardinal,
          id_jenis: idCardinalUmum,
          artikel: 'C001',
          kode_barang: 'K001',
          barcode: '8992234567890',
          nama_barang: 'Kemeja Cardinal Casual',
          kategori: 'Kemeja',
          ukuran: 'L',
          satuan: 'PCS',
          stok_minimum: 5,
          stok_area: 10,
          stok_gudang: 20
        },
        {
          id_brand: idCardinal,
          id_jenis: idCardinalEks,
          artikel: 'C002',
          kode_barang: 'K002',
          barcode: '8992234567891',
          nama_barang: 'Celana Chino Cardinal Slim',
          kategori: 'Celana Panjang',
          ukuran: '34',
          satuan: 'PCS',
          stok_minimum: 5,
          stok_area: 6,
          stok_gudang: 12
        },
        {
          id_brand: idCardinal,
          id_jenis: idCardinalUmum,
          artikel: 'C003',
          kode_barang: 'K003',
          barcode: '8992234567892',
          nama_barang: 'Polo Shirt Cardinal Red',
          kategori: 'Kaos',
          ukuran: 'M',
          satuan: 'PCS',
          stok_minimum: 5,
          stok_area: 14,
          stok_gudang: 22
        },
        // Carvil (3 products)
        {
          id_brand: idCarvil,
          id_jenis: idCarvilRetail,
          artikel: 'V001',
          kode_barang: 'R001',
          barcode: '8993234567890',
          nama_barang: 'Sandal Carvil Sponge Neo',
          kategori: 'Alas Kaki',
          ukuran: '41',
          satuan: 'PCS',
          stok_minimum: 10,
          stok_area: 20,
          stok_gudang: 40
        },
        {
          id_brand: idCarvil,
          id_jenis: idCarvilRetail,
          artikel: 'V002',
          kode_barang: 'R002',
          barcode: '8993234567891',
          nama_barang: 'Sepatu Sneakers Carvil Active',
          kategori: 'Alas Kaki',
          ukuran: '42',
          satuan: 'PCS',
          stok_minimum: 5,
          stok_area: 5,
          stok_gudang: 18
        },
        {
          id_brand: idCarvil,
          id_jenis: idCarvilGrosir,
          artikel: 'V003',
          kode_barang: 'R003',
          barcode: '8993234567892',
          nama_barang: 'Kaos Singlet Carvil White',
          kategori: 'Kaos',
          ukuran: 'XL',
          satuan: 'PCS',
          stok_minimum: 15,
          stok_area: 30,
          stok_gudang: 60
        }
      ];

      for (const p of dummyProducts) {
        await seedProduct(p, idSuperUser);
      }
    });

    console.log('Idempotent database seeding completed successfully!');
    console.log('Demo Credentials:');
    console.log('- Super Admin: superadmin / admin123');
    console.log('- Admin LOIS: rikoh / admin123');
    console.log('- Admin Cardinal: cece / admin123');
    console.log('- Admin Carvil: ardi / admin123');

  } catch (err) {
    console.error('Failed to seed PostgreSQL database:', err.message);
  }
}

if (require.main === module) {
  seed().then(() => process.exit(0));
}

module.exports = seed;
