import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Buka undangan untuk masuk atau membuat akun. Jika Anda tidak mengharapkan undangan ini, abaikan email ini.';

const DONE = 'Anda tidak perlu memutuskan lagi.';

export const id: EmailLocaleTexts = {
  linkHint: 'Atau buka tautan ini:',
  words: {
    someone: 'Seseorang',
    untitled: 'Tanpa judul',
    owner: 'pemilik',
    manager: 'manajer',
    member: 'anggota',
    due: 'Tenggat: {date}',
    more: '{names} dan {count} lainnya',
  },
  notices: {
    assigned: {
      head: '{actor} menugaskan sebuah issue kepada Anda',
      subject: 'Ditugaskan kepada Anda: {ref} {title}',
      button: 'Buka issue',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} menyebut Anda di sebuah issue',
      subject: 'Anda disebut: {ref} {title}',
      button: 'Buka issue',
    },
    commentMentioned: {
      head: '{actor} menyebut Anda dalam komentar',
      subject: 'Anda disebut: {ref} {title}',
      button: 'Balas',
    },
    commented: {
      head: '{actor} mengomentari issue yang Anda ikuti',
      subject: 'Komentar baru: {ref} {title}',
      button: 'Buka komentar',
    },
    stateChanged: {
      head: '{actor} memindahkan issue dari {from} ke {to}',
      subject: 'Dipindahkan ke {to}: {ref} {title}',
      button: 'Buka issue',
    },
    reacted: {
      head: '{emoji} {actor} bereaksi pada komentar Anda',
      subject: 'Reaksi pada komentar Anda: {ref} {title}',
      button: 'Buka komentar',
    },
    documentMentioned: {
      head: '{actor} menyebut Anda di sebuah halaman',
      subject: 'Anda disebut: {document}',
      button: 'Buka halaman',
    },
    documentCommentMentioned: {
      head: '{actor} menyebut Anda dalam komentar di sebuah halaman',
      subject: 'Anda disebut: {document}',
      button: 'Balas',
    },
    approvalReceived: {
      head: '{agent} memerlukan persetujuan Anda',
      subject: 'Perlu persetujuan Anda: {title}',
      button: 'Setujui atau tolak',
    },
    approvalAssigned: {
      head: '{actor} meneruskan permintaan dari {agent} kepada Anda',
      subject: 'Perlu persetujuan Anda: {title}',
      button: 'Setujui atau tolak',
    },
    approvalApproved: {
      head: '{actor} menyetujui permintaan dari {agent}',
      subject: 'Disetujui: {title}',
      button: 'Buka permintaan',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} menolak permintaan dari {agent}',
      subject: 'Ditolak: {title}',
      button: 'Buka permintaan',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} tidak lagi memerlukan persetujuan Anda',
      subject: 'Tidak diperlukan lagi: {title}',
      button: 'Buka permintaan',
    },
    approvalPassedOn: {
      head: '{person} kini memutuskan permintaan dari {agent}',
      subject: 'Diteruskan ke {person}: {title}',
      button: 'Buka daftar permintaan',
      note: DONE,
    },
  },
  templates: {
    reset: {
      subject: 'Atur ulang kata sandi Anda',
      body: 'Gunakan tautan di bawah untuk mengatur kata sandi baru. Abaikan email ini jika Anda tidak memintanya.',
      button: 'Atur kata sandi baru',
    },
    verify: {
      subject: 'Konfirmasi alamat email Anda',
      body: 'Gunakan tautan di bawah untuk mengonfirmasi alamat ini dan menyelesaikan pendaftaran.',
      button: 'Konfirmasi alamat',
    },
    magic: {
      subject: 'Tautan masuk Anda',
      body: 'Gunakan tautan di bawah untuk masuk. Tautan ini hanya berfungsi sekali dan segera kedaluwarsa.',
      button: 'Masuk',
    },
    inviteProject: {
      subject: 'Anda diundang ke {project} di {site_name}',
      body: `{inviter} mengundang Anda untuk bergabung dengan {project} sebagai {role}.\n\n${INVITE_NEXT}`,
      button: 'Buka undangan',
    },
    inviteTeam: {
      subject: 'Anda diundang ke {team} di {site_name}',
      body: `{inviter} mengundang Anda untuk bergabung dengan tim {team} sebagai {role}.\n\n${INVITE_NEXT}`,
      button: 'Buka undangan',
    },
    joinRequested: {
      subject: '{requester} minta bergabung ke {workspace}',
      body: '{requester} minta bergabung ke workspace {workspace} di {site_name}.\n\nTambahkan orang ini ke proyek atau tolak permintaannya di kotak masuk Anda.',
      button: 'Buka permintaan',
    },
    joinAccepted: {
      subject: 'Anda ditambahkan ke {workspace}',
      body: '{actor} menyetujui permintaan Anda untuk bergabung ke workspace {workspace} dan menambahkan Anda ke proyek {project} sebagai {role}.',
      button: 'Buka proyek',
    },
    test: {
      subject: 'Tes email {site_name}',
      body: 'Jika Anda bisa membaca ini, email dari {site_name} berfungsi.',
      button: '',
    },
  },
};
