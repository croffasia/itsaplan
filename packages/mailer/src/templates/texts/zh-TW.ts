import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT = '開啟邀請即可登入或建立帳號。如果你並未預期收到此邀請，請忽略這封電子郵件。';

export const zhTW: EmailLocaleTexts = {
  linkHint: '或開啟此連結：',
  words: {
    someone: '某位使用者',
    untitled: '無標題',
    owner: '所有者',
    manager: '管理者',
    member: '成員',
  },
  events: {
    assigned: '{actor} 將工作項目指派給你',
    mentioned: '{actor} 提及了你',
    commented: '{actor} 發表了留言',
    stateChanged: '{actor} 將狀態從 {from} 更改為 {to}',
    stateChangedPlain: '{actor} 更改了狀態',
    reacted: '{actor} 用 {emoji} 回應了你的留言',
    requestReceived: '來自 {actor} 的新請求',
    requestAssigned: '{actor} 將請求指派給你',
    requestDecided: '{actor} 對請求作出了決定',
  },
  templates: {
    reset: {
      subject: '重設密碼',
      body: '請使用下方連結設定新密碼。如果這不是你的操作，請忽略這封電子郵件。',
      button: '設定新密碼',
    },
    verify: {
      subject: '驗證你的電子郵件地址',
      body: '請使用下方連結驗證此地址並完成註冊。',
      button: '驗證地址',
    },
    magic: {
      subject: '你的登入連結',
      body: '請使用下方連結登入。此連結只能使用一次，且很快就會失效。',
      button: '登入',
    },
    inviteProject: {
      subject: '你受邀加入 {site_name} 上的 {project}',
      body: `{inviter} 邀請你以 {role} 身分加入 {project}。\n\n${INVITE_NEXT}`,
      button: '開啟邀請',
    },
    inviteTeam: {
      subject: '你受邀加入 {site_name} 上的 {team}',
      body: `{inviter} 邀請你以 {role} 身分加入團隊 {team}。\n\n${INVITE_NEXT}`,
      button: '開啟邀請',
    },
    joinRequested: {
      subject: '{requester} 申請加入 {workspace}',
      body: '{requester} 申請加入 {site_name} 上的工作區 {workspace}。\n\n請在收件匣中將對方新增到專案，或拒絕該申請。',
      button: '開啟申請',
    },
    joinAccepted: {
      subject: '你已加入 {workspace}',
      body: '{actor} 通過了你加入工作區 {workspace} 的申請，並以 {role} 身分將你新增到專案 {project}。',
      button: '開啟專案',
    },
    assigned: {
      subject: '{ref}：已指派給你',
      body: '{actor} 將此工作項目指派給你。\n\n{ref}：{title}',
      button: '開啟工作項目',
    },
    mentioned: {
      subject: '{ref}：有人提及了你',
      body: '{actor} 在此工作項目中提及了你。\n\n{ref}：{title}',
      button: '開啟工作項目',
    },
    commented: {
      subject: '{ref}：新留言',
      body: '{actor} 在此工作項目發表了留言。\n\n{ref}：{title}',
      button: '開啟留言',
    },
    stateChanged: {
      subject: '{ref}：狀態已更改為 {to}',
      body: '{actor} 將此工作項目的狀態從 {from} 更改為 {to}。\n\n{ref}：{title}',
      button: '開啟工作項目',
    },
    reacted: {
      subject: '{ref}：{actor} 回應了你的留言',
      body: '{actor} 用 {emoji} 回應了你的留言。\n\n{ref}：{title}',
      button: '開啟留言',
    },
    documentMentioned: {
      subject: '{document}：有人提及了你',
      body: '{actor} 在此文件中提及了你。\n\n{document}',
      button: '開啟文件',
    },
    documentCommentMentioned: {
      subject: '{document}：有人提及了你',
      body: '{actor} 在此文件的留言中提及了你。\n\n{document}',
      button: '開啟文件',
    },
    memberRequestReceived: {
      subject: '新請求：{title}',
      body: '{actor} 送出了一個請求。\n\n{title}',
      button: '開啟請求',
    },
    memberRequestAssigned: {
      subject: '已指派給你：{title}',
      body: '{actor} 將此請求指派給你。\n\n{title}',
      button: '開啟請求',
    },
    memberRequestDecided: {
      subject: '請求已有決定：{title}',
      body: '{actor} 對此請求作出了決定。\n\n{title}',
      button: '開啟請求',
    },
    test: {
      subject: '{site_name} 電子郵件測試',
      body: '如果你看得到這封信，表示 {site_name} 的電子郵件功能正常。',
      button: '',
    },
  },
};
