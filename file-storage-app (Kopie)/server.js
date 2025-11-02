// server.js
const express = require('express');
const multer  = require('multer');
const fs = require('fs');
const path = require('path');
const session = require('express-session');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000; // Render setzt automatisch PORT

// --- Middleware ---
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('public'));
app.use(session({
  secret: process.env.SESSION_SECRET || 'geheimeschluessel123',
  resave: false,
  saveUninitialized: false
}));

// --- Daten speichern ---
const usersFile = './users.json';
const uploadsDir = './uploads';

// Erstellt Ordner/Datei falls nicht vorhanden
if (!fs.existsSync(usersFile)) fs.writeFileSync(usersFile, JSON.stringify([]));
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);

// --- Multer Setup (beliebige Dateien) ---
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const userDir = path.join(uploadsDir, req.session.username);
    if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true });
    cb(null, userDir);
  },
  filename: (req, file, cb) => {
    const id = crypto.randomBytes(8).toString('hex');
    cb(null, id + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// --- Benutzer Hilfsfunktionen ---
function loadUsers() {
  return JSON.parse(fs.readFileSync(usersFile, 'utf8'));
}

function saveUsers(users) {
  fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));
}

// --- Auth Middleware ---
function requireLogin(req, res, next) {
  if (!req.session.username) return res.status(401).json({ error: 'Nicht eingeloggt' });
  next();
}

// --- Routes ---

// Registrierung
app.post('/api/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.json({ ok: false, error: 'Alle Felder ausfüllen' });

  const users = loadUsers();
  if (users.find(u => u.username === username)) return res.json({ ok: false, error: 'Benutzer existiert schon' });

  users.push({ username, password });
  saveUsers(users);
  res.json({ ok: true });
});

// Login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const users = loadUsers();
  const user = users.find(u => u.username === username && u.password === password);
  if (!user) return res.json({ ok: false, error: 'Falscher Benutzer oder Passwort' });

  req.session.username = username;
  res.json({ ok: true });
});

// Logout
app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ ok: true });
});

// Benutzerinfo
app.get('/api/me', (req, res) => {
  if (!req.session.username) return res.json({ loggedIn: false });
  res.json({ loggedIn: true, username: req.session.username });
});

// Datei hochladen (mehrere)
app.post('/api/upload', requireLogin, upload.array('file'), (req, res) => {
  if (!req.files || req.files.length === 0) return res.json({ ok: false, error: 'Keine Datei hochgeladen' });
  res.json({ ok: true, count: req.files.length });
});

// Dateien auflisten
app.get('/api/files', requireLogin, (req, res) => {
  const userDir = path.join(uploadsDir, req.session.username);
  if (!fs.existsSync(userDir)) return res.json({ ok: true, files: [] });

  const files = fs.readdirSync(userDir).map(f => {
    const stats = fs.statSync(path.join(userDir, f));
    return { id: f.split('.')[0], original_name: f, size: stats.size };
  });
  res.json({ ok: true, files });
});

// Datei downloaden
app.get('/api/files/:id/download', requireLogin, (req, res) => {
  const userDir = path.join(uploadsDir, req.session.username);
  const file = fs.readdirSync(userDir).find(f => f.startsWith(req.params.id));
  if (!file) return res.status(404).send('Datei nicht gefunden');

  res.download(path.join(userDir, file), file);
});

// Datei löschen
app.delete('/api/files/:id', requireLogin, (req, res) => {
  const userDir = path.join(uploadsDir, req.session.username);
  const file = fs.readdirSync(userDir).find(f => f.startsWith(req.params.id));
  if (!file) return res.json({ ok: false });

  fs.unlinkSync(path.join(userDir, file));
  res.json({ ok: true });
});

// --- Server starten ---
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server läuft auf Port ${PORT}`);
});

