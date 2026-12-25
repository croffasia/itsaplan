import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT = '打开邀请即可登录或创建账户。如果你没有预期收到此邀请，请忽略这封邮件。';

const DONE = '你无需再处理。';

export const zhCN: EmailLocaleTexts = {
  linkHint: '或打开此链接：',
  words: {
    someone: '某位用户',
    untitled: '无标题',
    owner: '所有者',
    manager: '管理员',
    member: '成员',
    due: '截止日期：{date}',
    more: '{names} 及另外 {count} 个',
  },
  notices: {
    assigned: {
      head: '{actor} 将一个工作项指派给你',
      subject: '已指派给你：{ref} {title}',
      button: '打开工作项',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} 在工作项中提及了你',
      subject: '有人提及了你：{ref} {title}',
      button: '打开工作项',
    },
    commentMentioned: {
      head: '{actor} 在评论中提及了你',
      subject: '有人提及了你：{ref} {title}',
      button: '回复',
    },
    commented: {
      head: '{actor} 评论了你关注的工作项',
      subject: '新评论：{ref} {title}',
      button: '打开评论',
    },
    stateChanged: {
      head: '{actor} 将工作项从 {from} 移至 {to}',
      subject: '已移至 {to}：{ref} {title}',
      button: '打开工作项',
    },
    reacted: {
      head: '{emoji} {actor} 回应了你的评论',
      subject: '对你评论的回应：{ref} {title}',
      button: '打开评论',
    },
    documentMentioned: {
      head: '{actor} 在页面中提及了你',
      subject: '有人提及了你：{document}',
      button: '打开页面',
    },
    documentCommentMentioned: {
      head: '{actor} 在页面评论中提及了你',
      subject: '有人提及了你：{document}',
      button: '回复',
    },
    approvalReceived: {
      head: '{agent} 需要你的批准',
      subject: '需要你批准：{title}',
      button: '批准或拒绝',
    },
    approvalAssigned: {
      head: '{actor} 将 {agent} 的请求转交给你',
      subject: '需要你批准：{title}',
      button: '批准或拒绝',
    },
    approvalApproved: {
      head: '{actor} 批准了 {agent} 的请求',
      subject: '已批准：{title}',
      button: '打开请求',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} 拒绝了 {agent} 的请求',
      subject: '已拒绝：{title}',
      button: '打开请求',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} 不再需要你的批准',
      subject: '不再需要：{title}',
      button: '打开请求',
    },
    approvalPassedOn: {
      head: '{agent} 的请求现由 {person} 决定',
      subject: '已转交给 {person}：{title}',
      button: '打开请求列表',
      note: DONE,
    },
  },
  templates: {
    reset: {
      subject: '重置密码',
      body: '请使用下方链接设置新密码。如果这不是你的操作，请忽略这封邮件。',
      button: '设置新密码',
    },
    verify: {
      subject: '验证你的邮箱地址',
      body: '请使用下方链接验证此地址并完成注册。',
      button: '验证地址',
    },
    magic: {
      subject: '你的登录链接',
      body: '请使用下方链接登录。此链接只能使用一次，并将很快失效。',
      button: '登录',
    },
    inviteProject: {
      subject: '你受邀加入 {site_name} 上的 {project}',
      body: `{inviter} 邀请你以 {role} 身份加入 {project}。\n\n${INVITE_NEXT}`,
      button: '打开邀请',
    },
    inviteTeam: {
      subject: '你受邀加入 {site_name} 上的 {team}',
      body: `{inviter} 邀请你以 {role} 身份加入团队 {team}。\n\n${INVITE_NEXT}`,
      button: '打开邀请',
    },
    joinRequested: {
      subject: '{requester} 申请加入 {workspace}',
      body: '{requester} 申请加入 {site_name} 上的工作区 {workspace}。\n\n请在收件箱中将对方添加到项目，或拒绝该申请。',
      button: '打开申请',
    },
    joinAccepted: {
      subject: '你已加入 {workspace}',
      body: '{actor} 通过了你加入工作区 {workspace} 的申请，并以 {role} 身份将你添加到项目 {project}。',
      button: '打开项目',
    },
    test: {
      subject: '{site_name} 邮件测试',
      body: '如果你能看到这封邮件，说明 {site_name} 的邮件功能正常。',
      button: '',
    },
  },
};
