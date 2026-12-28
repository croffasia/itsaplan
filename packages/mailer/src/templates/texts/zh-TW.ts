import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT = '開啟邀請即可登入或建立帳號。如果你並未預期收到此邀請，請忽略這封電子郵件。';

const DONE = '你無需再處理。';

export const zhTW: EmailLocaleTexts = {
  linkHint: '或開啟此連結：',
  words: {
    someone: '某位使用者',
    untitled: '無標題',
    owner: '所有者',
    manager: '管理者',
    member: '成員',
    due: '截止日期：{date}',
    more: '{names} 及另外 {count} 個',
  },
  notices: {
    assigned: {
      head: '{actor} 將一個工作項目指派給你',
      subject: '已指派給你：{ref} {title}',
      button: '開啟工作項目',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} 在工作項目中提及了你',
      subject: '有人提及了你：{ref} {title}',
      button: '開啟工作項目',
    },
    commentMentioned: {
      head: '{actor} 在留言中提及了你',
      subject: '有人提及了你：{ref} {title}',
      button: '回覆',
    },
    commented: {
      head: '{actor} 在你關注的工作項目中留言',
      subject: '新留言：{ref} {title}',
      button: '開啟留言',
    },
    stateChanged: {
      head: '{actor} 將工作項目從 {from} 移至 {to}',
      subject: '已移至 {to}：{ref} {title}',
      button: '開啟工作項目',
    },
    reacted: {
      head: '{emoji} {actor} 回應了你的留言',
      subject: '對你留言的回應：{ref} {title}',
      button: '開啟留言',
    },
    documentMentioned: {
      head: '{actor} 在頁面中提及了你',
      subject: '有人提及了你：{document}',
      button: '開啟頁面',
    },
    documentCommentMentioned: {
      head: '{actor} 在頁面留言中提及了你',
      subject: '有人提及了你：{document}',
      button: '回覆',
    },
    approvalReceived: {
      head: '{agent} 需要你的核准',
      subject: '需要你核准：{title}',
      button: '核准或拒絕',
    },
    approvalAssigned: {
      head: '{actor} 將 {agent} 的請求轉交給你',
      subject: '需要你核准：{title}',
      button: '核准或拒絕',
    },
    approvalApproved: {
      head: '{actor} 核准了 {agent} 的請求',
      subject: '已核准：{title}',
      button: '開啟請求',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} 拒絕了 {agent} 的請求',
      subject: '已拒絕：{title}',
      button: '開啟請求',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} 不再需要你的核准',
      subject: '不再需要：{title}',
      button: '開啟請求',
    },
    approvalPassedOn: {
      head: '{agent} 的請求現由 {person} 決定',
      subject: '已轉交給 {person}：{title}',
      button: '開啟請求清單',
      note: DONE,
    },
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
    test: {
      subject: '{site_name} 電子郵件測試',
      body: '如果你看得到這封信，表示 {site_name} 的電子郵件功能正常。',
      button: '',
    },
  },
};
