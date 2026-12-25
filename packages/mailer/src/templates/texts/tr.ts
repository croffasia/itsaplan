import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Giriş yapmak veya hesap oluşturmak için daveti açın. Bu daveti beklemiyorsanız bu e-postayı yok sayabilirsiniz.';

export const tr: EmailLocaleTexts = {
  linkHint: 'Veya bu bağlantıyı açın:',
  words: {
    someone: 'Biri',
    untitled: 'Başlıksız',
    owner: 'sahip',
    manager: 'yönetici',
    member: 'üye',
  },
  events: {
    assigned: '{actor} bu işi size atadı',
    mentioned: '{actor} sizden bahsetti',
    commented: '{actor} bir yorum yaptı',
    stateChanged: '{actor} durumu {from} değerinden {to} değerine değiştirdi',
    stateChangedPlain: '{actor} durumu değiştirdi',
    reacted: '{actor}, yorumunuza {emoji} ile tepki verdi',
    requestReceived: 'Yeni talep. Gönderen: {actor}',
    requestAssigned: '{actor} talebi size atadı',
    requestDecided: '{actor} talep hakkında karar verdi',
  },
  templates: {
    reset: {
      subject: 'Şifrenizi sıfırlayın',
      body: 'Yeni şifre belirlemek için aşağıdaki bağlantıyı kullanın. Bunu siz istemediyseniz bu e-postayı yok sayın.',
      button: 'Yeni şifre belirle',
    },
    verify: {
      subject: 'E-posta adresinizi onaylayın',
      body: 'Bu adresi onaylamak ve kaydı tamamlamak için aşağıdaki bağlantıyı kullanın.',
      button: 'Adresi onayla',
    },
    magic: {
      subject: 'Giriş bağlantınız',
      body: 'Giriş yapmak için aşağıdaki bağlantıyı kullanın. Bağlantı bir kez çalışır ve kısa süre sonra geçersiz olur.',
      button: 'Giriş yap',
    },
    inviteProject: {
      subject: '{site_name} üzerinde {project} için davet edildiniz',
      body: `{inviter} sizi {role} rolüyle {project} projesine davet etti.\n\n${INVITE_NEXT}`,
      button: 'Daveti aç',
    },
    inviteTeam: {
      subject: '{site_name} üzerinde {team} için davet edildiniz',
      body: `{inviter} sizi {role} rolüyle {team} ekibine davet etti.\n\n${INVITE_NEXT}`,
      button: 'Daveti aç',
    },
    joinRequested: {
      subject: '{requester}, {workspace} alanına katılmak istiyor',
      body: '{requester}, {site_name} üzerindeki {workspace} çalışma alanına katılmak istiyor.\n\nBu kişiyi bir projeye ekleyin veya isteği gelen kutunuzda reddedin.',
      button: 'İsteği aç',
    },
    joinAccepted: {
      subject: '{workspace} alanına eklendiniz',
      body: '{actor}, {workspace} çalışma alanına katılma isteğinizi kabul etti ve sizi {role} rolüyle {project} projesine ekledi.',
      button: 'Projeyi aç',
    },
    assigned: {
      subject: '{ref}: size atandı',
      body: '{actor} bu işi size atadı.\n\n{ref}: {title}',
      button: 'İşi aç',
    },
    mentioned: {
      subject: '{ref}: sizden bahsedildi',
      body: '{actor} bu işte sizden bahsetti.\n\n{ref}: {title}',
      button: 'İşi aç',
    },
    commented: {
      subject: '{ref}: yeni yorum',
      body: '{actor} bu işe yorum yaptı.\n\n{ref}: {title}',
      button: 'Yorumu aç',
    },
    stateChanged: {
      subject: '{ref}: durum {to} olarak değişti',
      body: '{actor} bu işin durumunu {from} değerinden {to} değerine değiştirdi.\n\n{ref}: {title}',
      button: 'İşi aç',
    },
    reacted: {
      subject: '{ref}: {actor} yorumunuza tepki verdi',
      body: '{actor}, yorumunuza {emoji} ile tepki verdi.\n\n{ref}: {title}',
      button: 'Yorumu aç',
    },
    documentMentioned: {
      subject: '{document}: sizden bahsedildi',
      body: '{actor} bu belgede sizden bahsetti.\n\n{document}',
      button: 'Belgeyi aç',
    },
    documentCommentMentioned: {
      subject: '{document}: sizden bahsedildi',
      body: '{actor} bu belgedeki bir yorumda sizden bahsetti.\n\n{document}',
      button: 'Belgeyi aç',
    },
    memberRequestReceived: {
      subject: 'Yeni talep: {title}',
      body: '{actor} bir talep gönderdi.\n\n{title}',
      button: 'Talebi aç',
    },
    memberRequestAssigned: {
      subject: 'Size atandı: {title}',
      body: '{actor} bu talebi size atadı.\n\n{title}',
      button: 'Talebi aç',
    },
    memberRequestDecided: {
      subject: 'Talep hakkında karar: {title}',
      body: '{actor} bu talep hakkında karar verdi.\n\n{title}',
      button: 'Talebi aç',
    },
    test: {
      subject: '{site_name} e-posta testi',
      body: 'Bunu okuyabiliyorsanız {site_name} e-postaları çalışıyor.',
      button: '',
    },
  },
};
