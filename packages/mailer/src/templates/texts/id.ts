import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Buka undangan untuk masuk atau membuat akun. Jika Anda tidak mengharapkan undangan ini, abaikan email ini.';

export const id: EmailLocaleTexts = {
  linkHint: 'Atau buka tautan ini:',
  words: {
    someone: 'Seseorang',
    untitled: 'Tanpa judul',
    owner: 'pemilik',
    manager: 'manajer',
    member: 'anggota',
  },
  events: {
    assigned: '{actor} menetapkan issue ini kepada Anda',
    mentioned: '{actor} menyebut Anda',
    commented: '{actor} berkomentar',
    stateChanged: '{actor} mengubah status dari {from} ke {to}',
    stateChangedPlain: '{actor} mengubah status',
    reacted: '{actor} bereaksi pada komentar Anda dengan {emoji}',
    requestReceived: 'Permintaan baru dari {actor}',
    requestAssigned: '{actor} menugaskan permintaan ini kepada Anda',
    requestDecided: '{actor} mengambil keputusan atas permintaan',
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
    assigned: {
      subject: '{ref}: ditugaskan kepada Anda',
      body: '{actor} menugaskan issue ini kepada Anda.\n\n{ref}: {title}',
      button: 'Buka issue',
    },
    mentioned: {
      subject: '{ref}: Anda disebut',
      body: '{actor} menyebut Anda di issue ini.\n\n{ref}: {title}',
      button: 'Buka issue',
    },
    commented: {
      subject: '{ref}: komentar baru',
      body: '{actor} mengomentari issue ini.\n\n{ref}: {title}',
      button: 'Buka komentar',
    },
    stateChanged: {
      subject: '{ref}: status diubah ke {to}',
      body: '{actor} mengubah status issue ini dari {from} ke {to}.\n\n{ref}: {title}',
      button: 'Buka issue',
    },
    reacted: {
      subject: '{ref}: {actor} bereaksi pada komentar Anda',
      body: '{actor} bereaksi pada komentar Anda dengan {emoji}.\n\n{ref}: {title}',
      button: 'Buka komentar',
    },
    documentMentioned: {
      subject: '{document}: Anda disebut',
      body: '{actor} menyebut Anda di dokumen ini.\n\n{document}',
      button: 'Buka dokumen',
    },
    documentCommentMentioned: {
      subject: '{document}: Anda disebut',
      body: '{actor} menyebut Anda dalam komentar di dokumen ini.\n\n{document}',
      button: 'Buka dokumen',
    },
    memberRequestReceived: {
      subject: 'Permintaan baru: {title}',
      body: '{actor} mengirim permintaan.\n\n{title}',
      button: 'Buka permintaan',
    },
    memberRequestAssigned: {
      subject: 'Ditugaskan kepada Anda: {title}',
      body: '{actor} menugaskan permintaan ini kepada Anda.\n\n{title}',
      button: 'Buka permintaan',
    },
    memberRequestDecided: {
      subject: 'Keputusan permintaan: {title}',
      body: '{actor} mengambil keputusan atas permintaan ini.\n\n{title}',
      button: 'Buka permintaan',
    },
    test: {
      subject: 'Tes email {site_name}',
      body: 'Jika Anda bisa membaca ini, email dari {site_name} berfungsi.',
      button: '',
    },
  },
};
