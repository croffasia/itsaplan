import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Mở lời mời để đăng nhập hoặc tạo tài khoản. Nếu bạn không chờ lời mời này, bạn có thể bỏ qua email này.';

export const vi: EmailLocaleTexts = {
  linkHint: 'Hoặc mở liên kết này:',
  words: {
    someone: 'Một người',
    untitled: 'Không có tiêu đề',
    owner: 'chủ sở hữu',
    manager: 'quản lý',
    member: 'thành viên',
  },
  templates: {
    reset: {
      subject: 'Đặt lại mật khẩu',
      body: 'Dùng liên kết bên dưới để đặt mật khẩu mới. Bỏ qua email này nếu bạn không yêu cầu.',
      button: 'Đặt mật khẩu mới',
    },
    verify: {
      subject: 'Xác nhận địa chỉ email',
      body: 'Dùng liên kết bên dưới để xác nhận địa chỉ này và hoàn tất đăng ký.',
      button: 'Xác nhận địa chỉ',
    },
    magic: {
      subject: 'Liên kết đăng nhập của bạn',
      body: 'Dùng liên kết bên dưới để đăng nhập. Liên kết chỉ dùng được một lần và sẽ sớm hết hạn.',
      button: 'Đăng nhập',
    },
    inviteProject: {
      subject: 'Bạn được mời vào {project} trên {site_name}',
      body: `{inviter} đã mời bạn tham gia {project} với vai trò {role}.\n\n${INVITE_NEXT}`,
      button: 'Mở lời mời',
    },
    inviteTeam: {
      subject: 'Bạn được mời vào {team} trên {site_name}',
      body: `{inviter} đã mời bạn tham gia nhóm {team} với vai trò {role}.\n\n${INVITE_NEXT}`,
      button: 'Mở lời mời',
    },
    assigned: {
      subject: '{ref}: đã giao cho bạn',
      body: '{actor} đã giao công việc này cho bạn.\n\n{ref}: {title}',
      button: 'Mở công việc',
    },
    mentioned: {
      subject: '{ref}: bạn được nhắc đến',
      body: '{actor} đã nhắc đến bạn trong công việc này.\n\n{ref}: {title}',
      button: 'Mở công việc',
    },
    commented: {
      subject: '{ref}: bình luận mới',
      body: '{actor} đã bình luận về công việc này.\n\n{ref}: {title}',
      button: 'Mở bình luận',
    },
    stateChanged: {
      subject: '{ref}: trạng thái đổi thành {to}',
      body: '{actor} đã đổi trạng thái của công việc này từ {from} thành {to}.\n\n{ref}: {title}',
      button: 'Mở công việc',
    },
    reacted: {
      subject: '{ref}: {actor} đã bày tỏ cảm xúc về bình luận của bạn',
      body: '{actor} đã bày tỏ cảm xúc {emoji} về bình luận của bạn.\n\n{ref}: {title}',
      button: 'Mở bình luận',
    },
    documentMentioned: {
      subject: '{document}: bạn được nhắc đến',
      body: '{actor} đã nhắc đến bạn trong tài liệu này.\n\n{document}',
      button: 'Mở tài liệu',
    },
    documentCommentMentioned: {
      subject: '{document}: bạn được nhắc đến',
      body: '{actor} đã nhắc đến bạn trong một bình luận về tài liệu này.\n\n{document}',
      button: 'Mở tài liệu',
    },
    test: {
      subject: 'Thử email từ {site_name}',
      body: 'Nếu bạn đọc được email này, email từ {site_name} đang hoạt động.',
      button: '',
    },
  },
};
