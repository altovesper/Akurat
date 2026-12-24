<div align="center">

<img src="public/icons/Akurat_Logo.svg" alt="Logo AKURAT" width="88" />

# AKURAT

**Asesmen Kimia Ukur Adaptif Terpadu**

Platform belajar kimia dengan ujian adaptif bertahap yang menunjukkan konsep mana yang belum dipahami, bukan hanya nilai akhir.<br />
Dikerjakan oleh [SCRIPTA Team](https://scripta.web.id).

[**Buka AKURAT → e-akurat.com**](https://e-akurat.com)

![Next.js](https://img.shields.io/badge/Next.js-14-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?logo=postgresql&logoColor=white)
![Firebase Auth](https://img.shields.io/badge/Firebase-Auth-ffca28?logo=firebase&logoColor=black)
![Tailwind](https://img.shields.io/badge/Tailwind-CSS-06b6d4?logo=tailwindcss&logoColor=white)

</div>

![AKURAT di web dan di ponsel](docs/readme/hero.jpg)

| | |
|---|---|
| **Masalah** | Ujian kimia biasa hanya memberi angka. Guru dan siswa tidak tahu konsep mana yang keliru, dan semua peserta mendapat soal yang sama apa pun kemampuannya. |
| **Untuk siapa** | Siswa dan guru kimia di sekolah, serta peserta ujian kompetensi kimia dari luar sekolah. |
| **Yang kami bawakan** | Ujian adaptif 3 tahap × 12 soal yang menyesuaikan tingkat kesulitan, mendiagnosis miskonsepsi, dan menerbitkan sertifikat yang bisa diverifikasi. |
| **Teknologi** | Next.js 14, TypeScript, Tailwind CSS, PostgreSQL 16, Firebase Auth, KaTeX, Vitest. |

## Masalah yang dihadapi

1. **Nilai tidak menjelaskan apa-apa.** Skor 60 tidak memberi tahu apakah siswa salah konsep mol, tertukar subskrip dengan koefisien, atau sekadar salah hitung.
2. **Satu soal untuk semua.** Ujian berbentuk tetap terlalu mudah bagi siswa yang kuat dan terlalu sulit bagi yang tertinggal, jadi hasilnya kurang presisi di kedua ujung.
3. **Guru kewalahan.** Membuat materi dengan rumus kimia, menyusun bank soal, menjadwalkan ujian, dan merekap hasil per butir soal dikerjakan di banyak alat yang terpisah.
4. **Sertifikat mudah dipalsukan.** Lembaga yang menerima sertifikat kompetensi tidak punya cara cepat untuk memeriksa keasliannya.

## Untuk siapa

| Pengguna | Portal | Kebutuhan |
|---|---|---|
| **Siswa** | Portal Sekolah | Belajar materi, latihan bertingkat, ikut ujian kelas, tahu bagian mana yang perlu diulang |
| **Guru** | Portal Sekolah | Kelas, materi dengan rumus, bank soal, jadwal ujian, rekap dan analisis butir soal |
| **Peserta ujian umum** | Portal Exam | Ujian adaptif berkode, riwayat hasil, sertifikat |
| **Pengelola** | Panel Admin | Pengguna, bank soal, ujian, sertifikat, token, analitik, anomali, jejak audit |

## Yang kami bawakan

| Masalah | Jawaban di AKURAT |
|---|---|
| Nilai tanpa penjelasan | **Diagnosis miskonsepsi**: jawaban salah dipetakan ke jenis kesalahan konsep, dengan sub-skor Knowing, Applying, dan Reasoning |
| Satu soal untuk semua | **Ujian adaptif bertahap (MAST)**: 3 tahap × 12 soal, tahap berikutnya menyesuaikan hasil tahap sebelumnya, dengan jeda antar tahap |
| Guru kewalahan | **Portal guru** dalam satu tempat: editor materi Markdown + KaTeX, bank soal dengan impor JSON, ujian 3 mode, tugas, rekap |
| Sertifikat mudah dipalsukan | **Verifikasi sertifikat publik**: siapa pun bisa memeriksa nomor seperti `AKR-2026-00012` |
| Siswa cepat bosan | **Gamifikasi**: XP, streak, dan lencana |

## Tampilan

### Web

<table>
  <tr>
    <td width="50%"><img src="docs/readme/web-materi.jpg" alt="Materi kimia" /></td>
    <td width="50%"><img src="docs/readme/web-miskonsepsi.jpg" alt="Contoh diagnosis miskonsepsi" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Tujuh topik dasar kimia</sub></td>
    <td align="center"><sub>Diagnosis: tertukar subskrip dan koefisien</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/readme/web-alur-ujian.jpg" alt="Alur ujian adaptif" /></td>
    <td width="50%"><img src="docs/readme/web-verifikasi.jpg" alt="Verifikasi sertifikat" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Alur ujian adaptif tiga tahap</sub></td>
    <td align="center"><sub>Verifikasi sertifikat untuk publik</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/readme/web-login.jpg" alt="Masuk Portal Sekolah" /></td>
    <td width="50%"><img src="docs/readme/web-exam-login.jpg" alt="Masuk Portal Exam" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Portal Sekolah: email atau Google</sub></td>
    <td align="center"><sub>Portal Exam: akun terpisah untuk peserta umum</sub></td>
  </tr>
</table>

### Ponsel

<table>
  <tr>
    <td width="34%"><img src="docs/readme/mobile-beranda.png" alt="AKURAT di ponsel" /></td>
    <td>Situs menyesuaikan layar ponsel, jadi siswa bisa belajar dan mengikuti ujian dari HP. Halaman yang membutuhkan login (dasbor siswa, guru, dan admin) tidak ditampilkan di sini karena memakai akun dan data sungguhan.</td>
  </tr>
</table>

## Fitur

**Siswa**: dasbor dan onboarding, bergabung ke kelas dengan kode, materi dengan rumus kimia, latihan mudah sampai sulit, ujian kelas dan hasilnya, chat kelas, profil dengan XP, streak, dan lencana.

**Guru**: kelas, editor materi (Markdown + rumus), bank soal dengan impor massal JSON, jadwal ujian 3 mode, tugas dengan tenggat dan pengingat, rekap serta analisis butir soal, daftar dan detail siswa.

**Peserta Exam**: daftar empat langkah, masuk ujian dengan kode, sesi ujian dengan jeda antar tahap, riwayat hasil, saldo token, sertifikat.

**Admin**: ringkasan KPI, pengguna dan kelas, bank soal dan taksonomi, ujian adaptif, anomali, token, sertifikat, analitik, konfigurasi, dan log audit.

## Teknologi

| Lapisan | Pilihan | Catatan |
|---|---|---|
| Aplikasi | Next.js 14 (App Router), React 18, TypeScript | Halaman dan API dalam satu proyek |
| Tampilan | Tailwind CSS, Framer Motion, Lucide | |
| Konten belajar | react-markdown, KaTeX | Rumus kimia dan matematika |
| Data | PostgreSQL 16 lewat `pg` | Dokumen JSONB; `src/lib/pg-firestore.ts` menjaga gaya kode Firestore sementara data ada di server sendiri |
| Hak akses | `src/lib/data-access.ts` | Kunci jawaban, kode ujian, dan daftar siswa disaring menurut peran di server |
| Login | Firebase Auth + Firebase Admin | Email/kata sandi dan Google; tidak menyimpan data belajar |
| Pengambilan data | SWR | Token login disertakan otomatis |
| Uji | Vitest, Testing Library | `npm run test:run` |
| Produksi | Node.js 20, PM2, Nginx, Cloudflare | Cadangan basis data harian |

## Menjalankan secara lokal

Butuh Node.js 20 dan PostgreSQL.

```bash
git clone https://github.com/ausartal/education-web-app.git
cd education-web-app
npm install
cp .env.example .env.local   # isi kunci Firebase, lalu tambahkan DATABASE_URL
npm run dev                  # http://localhost:3000
npm run test:run
```

## Struktur proyek

```
src/
├── app/
│   ├── (auth)/          # Login, Register, Forgot Password
│   ├── (dashboard)/     # Halaman siswa (kelas, materi, ujian, dll)
│   ├── (admin)/         # Halaman admin
│   ├── (public)/        # Landing page, About, dll
│   └── api/             # API Routes (Next.js Route Handlers)
│       ├── student/     # API endpoint siswa
│       ├── teacher/     # API endpoint guru
│       └── admin/       # API endpoint admin
├── components/
│   ├── admin/           # Komponen admin (sidebar, dll)
│   ├── guards/          # AuthGuard, RoleGuard
│   ├── landing/         # Komponen landing page
│   ├── layout/          # Navbar, Footer, MobileNav
│   └── teacher/         # RichEditor, MarkdownPreview
├── context/             # AuthContext
├── hooks/               # useToast, dll
└── lib/                 # firebase.ts, firebase-admin.ts
```

## Peran pengguna

| Role | Akses |
|------|-------|
| `student` | Dashboard siswa, materi, latihan, ujian, kelas |
| `teacher` | Semua akses siswa + kelola kelas, materi, ujian, tugas |
| `admin` | Semua akses + manajemen user, konten, konfigurasi sistem |

Akses admin panel: Login → Settings → "Masuk ke Admin Dashboard" (hanya tampil untuk role admin).

## Skrip utilitas

```bash
# Isi konten awal (materi dan bank soal) ke Firestore
npx ts-node --project tsconfig.seed.json scripts/seed-content.ts

# Buat akun siswa uji; password dari SEED_TEST_PASSWORD
SEED_TEST_PASSWORD=... npx ts-node --project tsconfig.seed.json scripts/seed-test-users.ts
```

Skrip untuk mengelola akun admin produksi tidak disertakan di repo ini.

## Dibuat oleh

<a href="https://scripta.web.id"><img src="docs/readme/scripta-logo.png" alt="SCRIPTA Team" width="44" align="left" /></a>

AKURAT dikerjakan oleh **SCRIPTA Team**: desain, aplikasi, basis data, sampai server produksi. Butuh platform belajar atau asesmen sejenis?<br />
[scripta.web.id](https://scripta.web.id) · works.scripta@gmail.com

## Lisensi

Proyek ini dikembangkan untuk keperluan penelitian dan pendidikan.
