const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Standard Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend client assets
app.use(express.static(path.join(__dirname, 'public')));

// Create public upload folders if they do not exist
const uploadsDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// ----------------------------------------------------
// MODULAR ROUTERS REGISTRATION
// ----------------------------------------------------
app.use('/api/auth', require('./routes/auth'));
app.use('/api/brands', require('./routes/brands'));
app.use('/api/users', require('./routes/users'));
app.use('/api/jenis-barang', require('./routes/jenis'));
app.use('/api/barang', require('./routes/barang'));
app.use('/api/transaksi', require('./routes/transaksi'));
app.use('/api/dashboard', require('./routes/dashboard'));

// Fallback routing for SPA to serve index.html for other unknown paths
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  console.log(`Open ${process.env.APP_URL || 'http://localhost:' + PORT} in your web browser`);
});
