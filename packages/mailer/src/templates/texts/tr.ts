import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Giriş yapmak veya hesap oluşturmak için daveti açın. Bu daveti beklemiyorsanız bu e-postayı yok sayabilirsiniz.';

const DONE = 'Artık karar vermeniz gerekmiyor.';

export const tr: EmailLocaleTexts = {
  linkHint: 'Veya bu bağlantıyı açın:',
  words: {
    someone: 'Biri',
    untitled: 'Başlıksız',
    owner: 'sahip',
    manager: 'yönetici',
    member: 'üye',
    due: 'Bitiş tarihi: {date}',
    more: '{names} ve {count} tane daha',
  },
  notices: {
    assigned: {
      head: '{actor} size bir iş atadı',
      subject: 'Size atandı: {ref} {title}',
      button: 'İşi aç',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} bir işte sizden bahsetti',
      subject: 'Sizden bahsedildi: {ref} {title}',
      button: 'İşi aç',
    },
    commentMentioned: {
      head: '{actor} bir yorumda sizden bahsetti',
      subject: 'Sizden bahsedildi: {ref} {title}',
      button: 'Yanıtla',
    },
    commented: {
      head: '{actor} takip ettiğiniz bir işe yorum yaptı',
      subject: 'Yeni yorum: {ref} {title}',
      button: 'Yorumu aç',
    },
    stateChanged: {
      head: '{actor} bir işin durumunu değiştirdi: {from} → {to}',
      subject: 'Yeni durum {to}: {ref} {title}',
      button: 'İşi aç',
    },
    reacted: {
      head: '{emoji} {actor} yorumunuza tepki verdi',
      subject: 'Yorumunuza tepki: {ref} {title}',
      button: 'Yorumu aç',
    },
    documentMentioned: {
      head: '{actor} bir sayfada sizden bahsetti',
      subject: 'Sizden bahsedildi: {document}',
      button: 'Sayfayı aç',
    },
    documentCommentMentioned: {
      head: '{actor} bir sayfadaki yorumda sizden bahsetti',
      subject: 'Sizden bahsedildi: {document}',
      button: 'Yanıtla',
    },
    approvalReceived: {
      head: '{agent} onayınızı bekliyor',
      subject: 'Onayınız gerekiyor: {title}',
      button: 'Onayla veya reddet',
    },
    approvalAssigned: {
      head: '{actor} size bir talep devretti. Gönderen: {agent}',
      subject: 'Onayınız gerekiyor: {title}',
      button: 'Onayla veya reddet',
    },
    approvalApproved: {
      head: '{actor} bir talebi onayladı. Gönderen: {agent}',
      subject: 'Onaylandı: {title}',
      button: 'Talebi aç',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} bir talebi reddetti. Gönderen: {agent}',
      subject: 'Reddedildi: {title}',
      button: 'Talebi aç',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} artık onayınızı beklemiyor',
      subject: 'Artık gerekmiyor: {title}',
      button: 'Talebi aç',
    },
    approvalPassedOn: {
      head: 'Bir talebe artık {person} karar veriyor. Gönderen: {agent}',
      subject: 'Devredildi, karar veren {person}: {title}',
      button: 'Talepleri aç',
      note: DONE,
    },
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
    test: {
      subject: '{site_name} e-posta testi',
      body: 'Bunu okuyabiliyorsanız {site_name} e-postaları çalışıyor.',
      button: '',
    },
  },
};
