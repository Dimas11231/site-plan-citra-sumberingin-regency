PANDUAN SINGKAT PEMASANGAN (10 MENIT)
Proyek: Citra Sumberingin Regency (PT. Sari Bumi Surya Buana)

1. Ekstrak folder ini ke laptop Anda.
2. Buka supabase.com -> buat akun gratis (Free Plan) -> New Project.
3. Di Supabase, buka menu SQL Editor -> New query -> salin seluruh isi file `database.sql` -> klik Run.
4. Di Supabase, buka menu Storage -> Create bucket bernama `progress-photos` -> centang Public bucket.
5. Di Supabase, buka Project Settings -> API -> salin `Project URL` dan `anon public key` ke dalam file `config.js`.
6. Buka `index.html` menggunakan VS Code (ekstensi Live Server) atau unggah folder ini ke Vercel / GitHub Pages (gratis).
7. Gunakan tombol "Mode Kalibrator" di pojok kanan atas aplikasi untuk mengklik 4 pojok setiap kavling di gambar `siteplan.png` dan menyimpannya ke database.
