import type { GuideTexts } from './types';

export const id: GuideTexts = {
  project: {
    name: 'Langkah awal',
    description:
      "Panduan singkat It's a Plan. Hapus proyek ini jika Anda sudah tidak membutuhkannya.",
  },
  initiative: {
    title: "Menyiapkan It's a Plan",
    description: [
      'Yang perlu dilakukan sebelum tim Anda mulai bekerja di sini.',
      'Ini inisiatif contoh. Kemajuannya bertambah saat Anda menyelesaikan issue di dalamnya.',
    ],
  },
  cycle: {
    name: 'Dua minggu pertama',
    goal: 'Menyiapkan semuanya dan memulai proyek sungguhan yang pertama.',
  },
  checklist: 'Langkah',
  issues: (links) => ({
    board: {
      title: 'Kenali board',
      description: [
        "Proyek ini adalah panduan singkat It's a Plan. Setiap issue adalah satu langkah, dan Anda bisa mengerjakannya dalam urutan apa pun.",
        'Anda sedang melihat sebuah issue. Issue memiliki deskripsi, daftar periksa, dan properti seperti status, prioritas, dan tenggat waktu. Centang langkah di bawah setelah Anda melakukannya.',
        'Beberapa issue memiliki halaman Dokumen terlampir yang menjelaskan lebih banyak. Pada issue ini terlampir **Bagaimana semuanya tersusun**: apa itu workspace, tim, dan proyek, serta di mana pengaturannya.',
        `Anda bisa menghapus proyek ini jika sudah tidak membutuhkannya. Hapus dulu inisiatif contoh [Menyiapkan It's a Plan](${links.initiative}), karena inisiatif itu tidak ikut terhapus bersama proyek. Lalu buka [proyek tim Anda](${links.teamProjects}) dan pilih **Hapus proyek**.`,
      ],
      steps: [
        'Seret issue ini ke In Progress di board',
        'Atur prioritas dan tenggat waktunya',
        'Di board, tekan 2 untuk tabel dan 1 untuk kembali',
        'Tekan ⌘K atau Ctrl+K dan temukan issue ini lewat judulnya',
        'Tekan N dan buat issue Anda sendiri',
      ],
    },
    signUp: {
      title: 'Pilih siapa yang bisa mendaftar',
      description: [
        'Saat ini siapa pun yang membuka situs ini bisa membuat akun. Jika instans Anda ada di internet, ubah ini terlebih dahulu.',
        `Buka [Autentikasi](${links.authentication}) untuk memilih siapa yang bisa mendaftar, dan [Penyedia autentikasi](${links.authProvider}) untuk menghubungkan Google atau single sign-on.`,
        'Hal lain yang bisa Anda atur sebagai pemilik instance ada di halaman terlampir **Pengaturan seluruh instance**.',
      ],
      steps: [
        'Ubah pendaftaran menjadi Hanya undangan',
        'Hubungkan Google atau single sign-on, jika tim Anda memakainya',
      ],
    },
    email: {
      title: 'Siapkan email',
      description: [
        "It's a Plan mengirim email untuk mengatur ulang kata sandi dan untuk undangan. Selama email belum disiapkan, kata sandi yang terlupa tidak bisa diatur ulang, dan tautan undangan harus Anda kirim sendiri.",
        `Buka [Penyedia email](${links.emailProvider}) untuk menambahkannya.`,
      ],
      steps: ['Tambahkan server SMTP atau Resend', 'Kirim email uji'],
    },
    team: {
      title: 'Undang tim Anda',
      description: [
        'Seseorang bergabung dengan tim Anda dulu, lalu dengan proyek tempat Anda menambahkannya.',
        `Buka [Anggota tim](${links.teamMembers}) untuk mengundang seseorang. Jika email belum disiapkan, salin tautan undangan dan kirim langsung ke orang itu secara pribadi: siapa pun yang memiliki tautan bisa memakainya untuk bergabung.`,
        'Ada dua halaman terlampir. **Orang dan akses** menjelaskan peran mana yang diberikan. **Tim: membuat, meninggalkan, menghapus** membantu saat satu tim tidak lagi cukup.',
      ],
      steps: [
        'Undang rekan tim lewat email atau tautan',
        'Tambahkan rekan itu ke sebuah proyek',
        'Tugaskan sebuah issue kepadanya',
      ],
    },
    project: {
      title: 'Buat proyek pertama Anda',
      description: [
        'Sebuah proyek memuat pekerjaan untuk satu produk, klien, atau departemen: board, dokumen, cycle, dan orang-orangnya.',
        'Pindah dari aplikasi lain? Buat proyeknya dulu, lalu buka **Impor/Ekspor** di pengaturannya dan bawa masuk issue Anda.',
        'Untuk mengubah kolom, tipe issue, atau bidang, lihat halaman terlampir **Sesuaikan proyek dengan pekerjaan Anda**.',
      ],
      steps: [
        'Tekan B dan buat proyek untuk pekerjaan sungguhan',
        'Impor issue dari aplikasi lama Anda, jika ada',
      ],
    },
    initiatives: {
      title: 'Lihat cara kerja inisiatif',
      description: [
        'Inisiatif mengelompokkan issue yang menuju satu tujuan, misalnya sebuah peluncuran. Issue-nya bisa berasal dari proyek yang berbeda. Inisiatif menunjukkan seberapa banyak yang sudah selesai dan apakah Anda tepat waktu.',
        `Issue ini termasuk dalam inisiatif contoh: [Menyiapkan It's a Plan](${links.initiative}).`,
      ],
      steps: [
        'Buka inisiatif yang memuat issue ini',
        'Lihat kemajuan dan kesehatannya',
        'Buat inisiatif untuk tujuan Anda sendiri',
      ],
    },
    cycles: {
      title: 'Lihat cara kerja cycle',
      description: [
        'Cycle adalah periode tetap, misalnya dua minggu. Tim memilih issue yang akan diselesaikan dalam waktu itu. Issue yang belum selesai bisa pindah ke cycle berikutnya.',
        'Inisiatif berkaitan dengan tujuan, cycle berkaitan dengan waktu. Satu issue bisa ada di keduanya.',
        `Issue ini ada di cycle contoh: [Dua minggu pertama](${links.cycle}).`,
      ],
      steps: [
        'Buka cycle saat ini',
        'Tambahkan satu issue lagi ke dalamnya',
        'Selesaikan issue ini dan lihat kemajuannya berubah',
      ],
    },
    agent: {
      title: 'Tambahkan agen AI',
      description: [
        'Anda memberi issue kepada agen seperti kepada rekan tim. Agen mengerjakannya dan melapor di issue itu.',
        'Ada dua jenis:',
        `- **Internal** berjalan di sini, dengan model pilihan Anda. Tambahkan dulu kunci penyedia AI di [Integrasi](${links.integrations}).\n- **Eksternal** berjalan di komputer atau server Anda sendiri, misalnya Claude Code.`,
        `Buka [Agen AI](${links.agents}) untuk membuatnya.`,
        'Halaman terlampir **Cara kerja agen AI** menjelaskan apa yang menjalankan agen serta di mana melihat pekerjaan dan biayanya.',
      ],
      steps: [
        'Tambahkan kunci penyedia AI, atau siapkan agen di komputer Anda sendiri',
        'Buat agennya dan tambahkan ke proyek Anda',
        'Delegasikan sebuah issue kepadanya',
      ],
    },
    repository: {
      title: 'Hubungkan repositori (opsional)',
      description: [
        'Untuk tim yang menulis kode. Lewati issue ini jika tim Anda tidak menulis kode.',
        'Pull request akan tampil di issue yang terkait. Tulis `Fixes KEY-123` di pull request, dan issue itu ditutup saat pull request digabungkan.',
        'Buka **Repositori** di pengaturan proyek Anda.',
      ],
      steps: [
        'Hubungkan repositori ke proyek Anda',
        'Gabungkan sebuah pull request dan lihat issue-nya ditutup',
      ],
    },
  }),
  pages: (links) => ({
    basics: {
      title: 'Bagaimana semuanya tersusun',
      content: [
        'Semua di sini dibagi menjadi tiga tingkat:',
        [
          '- **Workspace** adalah seluruh perusahaan Anda.',
          '- **Tim** adalah sekelompok orang dan agen AI, beserta proyek mereka.',
          '- **Proyek** adalah satu jalur pekerjaan, misalnya sebuah produk atau klien. Proyek memiliki board, dokumen, dan cycle sendiri.',
        ],
        '## Siapa melihat apa',
        [
          '- Anggota hanya melihat proyek tempat mereka ditambahkan.',
          '- Pemilik dan manajer tim melihat semua proyek tim itu.',
          '- Pemilik dan manajer workspace melihat semua tim dan proyek di dalamnya.',
          '- Halaman privat di Dokumen hanya dilihat oleh pembuatnya dan orang yang diberi akses.',
        ],
        '## Di mana pengaturannya',
        [
          '| Pengaturan | Di mana membukanya |',
          '| --- | --- |',
          '| Akun Anda | Foto Anda di pojok kanan atas |',
          '| Proyek | **Pengaturan proyek** di menu proyek |',
          '| Tim | **Proyek** di bilah sisi, lalu ikon roda gigi di sebelah **Tim** |',
          '| Workspace | Ubin workspace di pojok kiri atas, lalu **Pengaturan workspace** |',
          '| Seluruh instance | Ikon perisai di pojok kiri bawah. Hanya pemilik instance yang melihatnya |',
        ],
      ],
    },
    teams: {
      title: 'Tim: membuat, meninggalkan, menghapus',
      content: [
        'Tim adalah sekelompok orang dengan proyek, agen AI, dan pengaturan sendiri. Satu tim cukup untuk perusahaan kecil. Buat tim lain saat sebuah kelompok membutuhkan proyek dan manajernya sendiri.',
        '## Membuat tim',
        [
          '1. Buka **Proyek** di bilah sisi.',
          '2. Tekan **+** di sebelah **Tim** dan masukkan nama.',
        ],
        `Anda menjadi pemilik tim baru itu. Awalnya, hanya pemilik workspace yang bisa membuat tim. Untuk mengizinkan orang lain, ubah **Siapa yang membuat tim** di [Pengaturan workspace](${links.workspaceSettings}).`,
        '## Meninggalkan tim',
        `Buka [pengaturan tim](${links.teamSettings}) lalu pilih **Tinggalkan tim**. Anda juga keluar dari semua proyeknya. Pemilik terakhir tidak bisa keluar: jadikan orang lain pemilik terlebih dahulu.`,
        '## Menghapus tim',
        [
          `1. Hapus [proyeknya](${links.teamProjects}).`,
          `2. Hapus [agen AI-nya](${links.agents}).`,
          `3. Buka [pengaturan tim](${links.teamSettings}) lalu pilih **Hapus tim**.`,
        ],
        'Jika tim dihapus oleh pemilik workspace, halaman Dokumen tim ikut terhapus. Pemilik tim lainnya harus memindahkan atau menghapus halaman itu terlebih dahulu.',
        'Orang-orangnya tetap memiliki akun dan tim mereka yang lain. Tim yang dihapus tidak bisa dipulihkan.',
      ],
    },
    access: {
      title: 'Orang dan akses',
      content: [
        'Akses terdiri dari dua bagian: peran seseorang di tim dan perannya di setiap proyek.',
        '## Peran di tim',
        [
          '| Peran | Yang bisa dilakukan |',
          '| --- | --- |',
          '| **Pemilik** | Mengelola tim: nama, peran, dan anggotanya. Memiliki akses penuh ke semua proyek tim |',
          '| **Manajer** | Membuat dan mengelola proyek serta mengundang orang. Melihat semua proyek tim dan bisa menjadikan dirinya pemilik proyek mana pun |',
          '| **Anggota** | Bekerja di proyek tempat ia ditambahkan |',
        ],
        `Anda memilih peran saat mengundang seseorang dan bisa mengubahnya nanti di [Anggota tim](${links.teamMembers}).`,
        '## Peran di proyek',
        'Peran proyek menentukan apa yang bisa dilakukan seseorang di sana: misalnya mengedit issue, tetapi tidak mengubah pengaturan. Orang baru mendapat peran **Member**. Dengan peran ini mereka bisa mengerjakan issue, inisiatif, cycle, dan dokumen, tetapi tidak mengubah susunan proyek.',
        `Butuh yang lain, misalnya akses hanya baca untuk klien? Buat peran Anda sendiri di [Peran proyek](${links.projectRoles}). Semua proyek tim bisa memakainya.`,
        '## Saat seseorang keluar',
        `Hapus orang itu di [Anggota tim](${links.teamMembers}). Ia kehilangan akses ke semua proyek tim. Jika ia juga pengelola workspace, hapus juga dari **Pengelola** di [Pengaturan workspace](${links.workspaceSettings}), kalau tidak ia masih bisa melihat proyek-proyek itu. Issue miliknya tetap ditugaskan kepadanya, jadi serahkan kepada orang lain.`,
      ],
    },
    agents: {
      title: 'Cara kerja agen AI',
      content: [
        'Agen AI adalah bagian dari tim dan bekerja di proyek tempat Anda menambahkannya, sama seperti orang.',
        '## Dua jenis agen',
        [
          `- **Internal** berjalan di sini, dengan model pilihan Anda. Agen ini membutuhkan kunci penyedia AI, yang Anda tambahkan di [Integrasi](${links.integrations}).`,
          '- **Eksternal** berjalan di komputer atau server Anda sendiri, misalnya Claude Code.',
        ],
        '## Apa yang menjalankan agen',
        [
          '- **Delegasi:** pilih agen sebagai delegasi sebuah issue.',
          '- **Sebutan:** tulis @ dan namanya di komentar pada issue atau halaman.',
          '- **Obrolan:** kirim pesan kepadanya di Beranda atau di proyek.',
          '- **Jadwal:** beri tugas yang berulang, di **Jadwal** pada menu proyek.',
          "- **Alur** (di It's a Plan Pro): beberapa agen bekerja bergiliran, dan masing-masing meneruskan hasilnya ke agen berikutnya. Atur di **Alur** pada menu proyek.",
        ],
        '## Apa yang bisa dilakukan agen',
        'Perannya di proyek menentukan batasnya, sama seperti orang. Anda juga bisa memberinya:',
        [
          `- [Alat](${links.agentTools}), untuk memakai layanan lain.`,
          `- [Keahlian](${links.agentSkills}), untuk agen internal: instruksi yang Anda tulis sekali dan aktifkan untuk beberapa agen.`,
        ],
        '## Memeriksa pekerjaan dan biayanya',
        [
          `- [Eksekusi agen](${links.agentRuns}) menunjukkan apa yang berjalan, yang menunggu, dan yang gagal. Anda bisa menghentikan eksekusi di sana.`,
          `- [Penggunaan](${links.agentUsage}) menunjukkan berapa yang dihabiskan agen untuk model.`,
        ],
      ],
    },
    setup: {
      title: 'Sesuaikan proyek dengan pekerjaan Anda',
      content: [
        'Proyek baru siap dipakai. Ubah saat Anda merasa ada yang kurang. Semuanya ada di **Pengaturan proyek**.',
        [
          '| Bagian | Kegunaannya |',
          '| --- | --- |',
          '| **Umum** | Mematikan bagian yang tidak Anda perlukan, misalnya cycle atau catatan. Isinya tetap disimpan |',
          '| **Status** | Mengganti nama kolom board atau menambahkan kolom sendiri, misalnya Review |',
          '| **Tipe issue** | Memisahkan jenis pekerjaan yang berbeda, misalnya bug dan fitur |',
          '| **Label** | Menandai issue menurut topik agar bisa difilter |',
          '| **Bidang kustom** | Menyimpan data Anda sendiri di issue, misalnya klien atau anggaran |',
          '| **Templat issue** | Memulai issue yang mirip dari teks yang sudah disiapkan |',
          '| **Tindakan** | Mengubah beberapa properti issue dengan satu tombol |',
        ],
        '## Mulai dari yang sederhana',
        'Pada minggu pertama, pakai kolom standar dan dua atau tiga label. Setiap bidang tambahan berarti satu hal lagi yang harus diisi.',
      ],
    },
    instance: {
      title: 'Pengaturan seluruh instance',
      content: [
        'Anda membuat akun pertama, jadi Anda adalah pemilik instance. Hanya Anda yang bisa membuka pengaturan ini: tekan ikon perisai di pojok kiri bawah.',
        [
          '| Bagian | Yang diatur di sana |',
          '| --- | --- |',
          `| [Autentikasi](${links.authentication}) | Siapa yang bisa mendaftar dan cara orang masuk |`,
          `| [Penyedia autentikasi](${links.authProvider}) | Masuk dengan Google atau single sign-on |`,
          `| [Penyedia email](${links.emailProvider}) | Cara mengirim pengaturan ulang kata sandi dan undangan |`,
          `| [Pengguna](${links.users}) | Semua akun: periksa apa yang bisa diakses seseorang, atau hapus akun |`,
          `| [Peran sistem](${links.systemRoles}) | Peran proyek yang didapat setiap tim |`,
          `| [Penyimpanan](${links.storage}) | Ukuran maksimum berkas dan besar ruang untuk setiap proyek |`,
          `| [Umum](${links.instanceGeneral}) | Tautan publik, akses API, dan batas untuk agen AI |`,
        ],
        '## Lakukan ini dulu',
        [
          '1. Pilih siapa yang bisa mendaftar, jika situs ini bisa diakses dari internet.',
          '2. Siapkan email. Tanpa email, tidak ada yang bisa mengatur ulang kata sandi yang terlupa.',
        ],
      ],
    },
    hosting: {
      title: 'Server sendiri atau Cloud',
      content: [
        "Anda bisa menjalankan It's a Plan di server sendiri, atau kami menjalankannya untuk Anda di It's a Plan Cloud. Aplikasinya sama. Bedanya adalah siapa yang mengurusnya.",
        [
          '|  | Server sendiri | Cloud |',
          '| --- | --- | --- |',
          '| **Server** | Anda yang menyiapkan dan membayarnya | Kami yang mengelola |',
          '| **Pembaruan** | Anda yang memasang | Kami yang memasang |',
          '| **Cadangan** | Cadangan rutin Anda atur sendiri. Salinan basis data juga disimpan sebelum pembaruan mengubahnya | Kami membuatnya setiap hari |',
          '| **Alamat** | Domain Anda sendiri | Alamat seperti acme.itsaplan.cloud |',
          '| **Lokasi data** | Di server Anda | Di basis data terpisah, pada server di Uni Eropa |',
          '| **Orang** | Tanpa batas | Tanpa batas |',
          '| **Penyimpanan dan eksekusi agen** | Sebanyak yang sanggup ditangani server Anda | Tergantung paket |',
          '| **Harga** | Edisi Community gratis. Team dan Pro berbayar, satu harga untuk seluruh instance | Dibayar per workspace, sudah termasuk lisensi Team atau Pro |',
        ],
        'Dalam kedua kasus, agen AI memakai kunci Anda sendiri, dan Anda membayar langsung ke penyedia AI.',
        '## Mana yang dipilih',
        [
          '- **Server sendiri**, jika ada orang di tim yang bisa mengurusnya atau data harus tetap di tempat Anda.',
          '- **Cloud**, jika Anda tidak ingin mengurus server, pembaruan, dan cadangan.',
        ],
        'Harga terkini: [Cloud](https://itsaplan.dev/cloud), [Team dan Pro untuk server sendiri](https://itsaplan.dev/pro).',
      ],
    },
  }),
};
