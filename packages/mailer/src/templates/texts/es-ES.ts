import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Abre la invitación para iniciar sesión o crear una cuenta. Si no esperabas esta invitación, puedes ignorar este correo.';

export const esES: EmailLocaleTexts = {
  linkHint: 'O abre este enlace:',
  words: {
    someone: 'Alguien',
    untitled: 'Sin título',
    owner: 'propietario',
    manager: 'administrador',
    member: 'miembro',
  },
  events: {
    assigned: '{actor} te ha asignado el ticket',
    mentioned: '{actor} te ha mencionado',
    commented: '{actor} ha comentado',
    stateChanged: '{actor} ha cambiado el estado de {from} a {to}',
    stateChangedPlain: '{actor} ha cambiado el estado',
    reacted: '{actor} reaccionó a tu comentario con {emoji}',
    requestReceived: 'Nueva solicitud de {actor}',
    requestAssigned: '{actor} te ha asignado la solicitud',
    requestDecided: '{actor} ha tomado una decisión sobre la solicitud',
  },
  templates: {
    reset: {
      subject: 'Restablece tu contraseña',
      body: 'Usa el enlace de abajo para definir una contraseña nueva. Ignora este correo si no lo has pedido.',
      button: 'Definir una contraseña nueva',
    },
    verify: {
      subject: 'Confirma tu dirección de correo',
      body: 'Usa el enlace de abajo para confirmar esta dirección y terminar el registro.',
      button: 'Confirmar la dirección',
    },
    magic: {
      subject: 'Tu enlace de inicio de sesión',
      body: 'Usa el enlace de abajo para iniciar sesión. Funciona una vez y caduca pronto.',
      button: 'Iniciar sesión',
    },
    inviteProject: {
      subject: 'Te han invitado a {project} en {site_name}',
      body: `{inviter} te ha invitado a unirte a {project} como {role}.\n\n${INVITE_NEXT}`,
      button: 'Abrir la invitación',
    },
    inviteTeam: {
      subject: 'Te han invitado a {team} en {site_name}',
      body: `{inviter} te ha invitado a unirte al equipo {team} como {role}.\n\n${INVITE_NEXT}`,
      button: 'Abrir la invitación',
    },
    joinRequested: {
      subject: '{requester} pide unirse a {workspace}',
      body: '{requester} pide unirse al espacio de trabajo {workspace} en {site_name}.\n\nAñade a esta persona a un proyecto o rechaza la solicitud en tu bandeja de entrada.',
      button: 'Abrir la solicitud',
    },
    joinAccepted: {
      subject: 'Te han añadido a {workspace}',
      body: '{actor} ha aceptado tu solicitud para unirte al espacio de trabajo {workspace} y te ha añadido al proyecto {project} como {role}.',
      button: 'Abrir el proyecto',
    },
    assigned: {
      subject: '{ref}: te lo han asignado',
      body: '{actor} te ha asignado este ticket.\n\n{ref}: {title}',
      button: 'Abrir el ticket',
    },
    mentioned: {
      subject: '{ref}: te han mencionado',
      body: '{actor} te ha mencionado en este ticket.\n\n{ref}: {title}',
      button: 'Abrir el ticket',
    },
    commented: {
      subject: '{ref}: comentario nuevo',
      body: '{actor} ha comentado este ticket.\n\n{ref}: {title}',
      button: 'Abrir el comentario',
    },
    stateChanged: {
      subject: '{ref}: estado cambiado a {to}',
      body: '{actor} ha cambiado el estado de este ticket de {from} a {to}.\n\n{ref}: {title}',
      button: 'Abrir el ticket',
    },
    reacted: {
      subject: '{ref}: {actor} reaccionó a tu comentario',
      body: '{actor} reaccionó a tu comentario con {emoji}.\n\n{ref}: {title}',
      button: 'Abrir el comentario',
    },
    documentMentioned: {
      subject: '{document}: te han mencionado',
      body: '{actor} te ha mencionado en este documento.\n\n{document}',
      button: 'Abrir el documento',
    },
    documentCommentMentioned: {
      subject: '{document}: te han mencionado',
      body: '{actor} te ha mencionado en un comentario de este documento.\n\n{document}',
      button: 'Abrir el documento',
    },
    memberRequestReceived: {
      subject: 'Nueva solicitud: {title}',
      body: '{actor} ha enviado una solicitud.\n\n{title}',
      button: 'Abrir la solicitud',
    },
    memberRequestAssigned: {
      subject: 'Te la han asignado: {title}',
      body: '{actor} te ha asignado esta solicitud.\n\n{title}',
      button: 'Abrir la solicitud',
    },
    memberRequestDecided: {
      subject: 'Decisión sobre la solicitud: {title}',
      body: '{actor} ha tomado una decisión sobre esta solicitud.\n\n{title}',
      button: 'Abrir la solicitud',
    },
    test: {
      subject: 'Prueba de correo de {site_name}',
      body: 'Si puedes leer esto, el correo de {site_name} funciona.',
      button: '',
    },
  },
};
