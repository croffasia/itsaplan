import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  '초대를 열어 로그인하거나 계정을 만드세요. 이 초대를 예상하지 못했다면 이 이메일을 무시해도 됩니다.';

const DONE = '더 이상 결정하지 않아도 됩니다.';

export const ko: EmailLocaleTexts = {
  linkHint: '또는 이 링크를 여세요:',
  words: {
    someone: '누군가',
    untitled: '제목 없음',
    owner: '소유자',
    manager: '관리자',
    member: '멤버',
    due: '마감일: {date}',
    more: '{names} 외 {count}개',
  },
  notices: {
    assigned: {
      head: '{actor}님이 나에게 이슈를 배정했습니다',
      subject: '나에게 배정됨: {ref} {title}',
      button: '이슈 열기',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor}님이 이슈에서 나를 멘션했습니다',
      subject: '멘션되었습니다: {ref} {title}',
      button: '이슈 열기',
    },
    commentMentioned: {
      head: '{actor}님이 댓글에서 나를 멘션했습니다',
      subject: '멘션되었습니다: {ref} {title}',
      button: '답글',
    },
    commented: {
      head: '{actor}님이 구독 중인 이슈에 댓글을 작성했습니다',
      subject: '새 댓글: {ref} {title}',
      button: '댓글 열기',
    },
    stateChanged: {
      head: '{actor}님이 이슈를 {from}에서 {to}(으)로 옮겼습니다',
      subject: '{to}(으)로 이동됨: {ref} {title}',
      button: '이슈 열기',
    },
    reacted: {
      head: '{emoji} {actor}님이 내 댓글에 반응했습니다',
      subject: '내 댓글에 대한 반응: {ref} {title}',
      button: '댓글 열기',
    },
    documentMentioned: {
      head: '{actor}님이 페이지에서 나를 멘션했습니다',
      subject: '멘션되었습니다: {document}',
      button: '페이지 열기',
    },
    documentCommentMentioned: {
      head: '{actor}님이 페이지 댓글에서 나를 멘션했습니다',
      subject: '멘션되었습니다: {document}',
      button: '답글',
    },
    approvalReceived: {
      head: '{agent}의 작업에 승인이 필요합니다',
      subject: '승인 필요: {title}',
      button: '승인 또는 거절',
    },
    approvalAssigned: {
      head: '{actor}님이 {agent}의 요청을 나에게 넘겼습니다',
      subject: '승인 필요: {title}',
      button: '승인 또는 거절',
    },
    approvalApproved: {
      head: '{actor}님이 {agent}의 요청을 승인했습니다',
      subject: '승인됨: {title}',
      button: '요청 열기',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor}님이 {agent}의 요청을 거절했습니다',
      subject: '거절됨: {title}',
      button: '요청 열기',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent}의 작업에 더 이상 승인이 필요하지 않습니다',
      subject: '더 이상 필요 없음: {title}',
      button: '요청 열기',
    },
    approvalPassedOn: {
      head: '이제 {person}님이 {agent}의 요청을 결정합니다',
      subject: '{person}님에게 넘어감: {title}',
      button: '요청 목록 열기',
      note: DONE,
    },
  },
  templates: {
    reset: {
      subject: '비밀번호 재설정',
      body: '아래 링크를 사용해 새 비밀번호를 설정하세요. 요청한 적이 없다면 이 이메일을 무시하세요.',
      button: '새 비밀번호 설정',
    },
    verify: {
      subject: '이메일 주소를 인증하세요',
      body: '아래 링크를 사용해 이 주소를 인증하고 가입을 완료하세요.',
      button: '주소 인증',
    },
    magic: {
      subject: '로그인 링크',
      body: '아래 링크를 사용해 로그인하세요. 이 링크는 한 번만 작동하며 곧 만료됩니다.',
      button: '로그인',
    },
    inviteProject: {
      subject: '{site_name}의 {project}에 초대되었습니다',
      body: `{inviter}님이 {role} 역할로 {project}에 참여하도록 초대했습니다.\n\n${INVITE_NEXT}`,
      button: '초대 열기',
    },
    inviteTeam: {
      subject: '{site_name}의 {team}에 초대되었습니다',
      body: `{inviter}님이 {role} 역할로 {team} 팀에 참여하도록 초대했습니다.\n\n${INVITE_NEXT}`,
      button: '초대 열기',
    },
    joinRequested: {
      subject: '{requester}님이 {workspace} 참여를 요청했습니다',
      body: '{requester}님이 {site_name}의 워크스페이스 {workspace}에 참여를 요청했습니다.\n\n받은편지함에서 이 사람을 프로젝트에 추가하거나 요청을 거절하세요.',
      button: '요청 열기',
    },
    joinAccepted: {
      subject: '{workspace}에 추가되었습니다',
      body: '{actor}님이 워크스페이스 {workspace} 참여 요청을 수락하고 {role} 역할로 {project} 프로젝트에 추가했습니다.',
      button: '프로젝트 열기',
    },
    test: {
      subject: '{site_name} 이메일 테스트',
      body: '이 메일이 보인다면 {site_name}의 이메일 발송이 정상입니다.',
      button: '',
    },
  },
};
