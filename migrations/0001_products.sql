CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, artist TEXT NOT NULL, genre TEXT NOT NULL,
  priceCents INTEGER NOT NULL CHECK(priceCents BETWEEN 1 AND 9999999),
  stock INTEGER NOT NULL CHECK(stock BETWEEN 0 AND 9999),
  cover INTEGER NOT NULL CHECK(cover BETWEEN 1 AND 8)
);
INSERT INTO products(title,artist,genre,priceCents,stock,cover) VALUES
('Solar Drift', 'Mira Vale', 'Ambient', 12900, 12, 1),
('Blue Hour', 'The North Line', 'Jazz', 9900, 7, 2),
('Soft Focus', 'June Fields', 'Indie', 11900, 4, 3),
('Signal Path', 'Orbit Club', 'Electronic', 14500, 9, 4);
