import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Abre la invitación para iniciar sesión o crear una cuenta. Si no esperabas esta invitación, puedes ignorar este correo.';

const DONE = 'Ya no tienes que decidir.';

export const esES: EmailLocaleTexts = {
  linkHint: 'O abre este enlace:',
  words: {
    someone: 'Alguien',
    untitled: 'Sin título',
    owner: 'propietario',
    manager: 'administrador',
    member: 'miembro',
    due: 'Vence el {date}',
    more: '{names} y {count} más',
  },
  notices: {
    assigned: {
      head: '{actor} te ha asignado un ticket',
      subject: 'Te lo han asignado: {ref} {title}',
      button: 'Abrir el ticket',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} te ha mencionado en un ticket',
      subject: 'Te han mencionado: {ref} {title}',
      button: 'Abrir el ticket',
    },
    commentMentioned: {
      head: '{actor} te ha mencionado en un comentario',
      subject: 'Te han mencionado: {ref} {title}',
      button: 'Responder',
    },
    commented: {
      head: '{actor} ha comentado un ticket que sigues',
      subject: 'Comentario nuevo: {ref} {title}',
      button: 'Abrir el comentario',
    },
    stateChanged: {
      head: '{actor} ha movido un ticket de {from} a {to}',
      subject: 'Movido a {to}: {ref} {title}',
      button: 'Abrir el ticket',
    },
    reacted: {
      head: '{emoji} {actor} ha reaccionado a tu comentario',
      subject: 'Reacción a tu comentario: {ref} {title}',
      button: 'Abrir el comentario',
    },
    documentMentioned: {
      head: '{actor} te ha mencionado en una página',
      subject: 'Te han mencionado: {document}',
      button: 'Abrir la página',
    },
    documentCommentMentioned: {
      head: '{actor} te ha mencionado en un comentario de una página',
      subject: 'Te han mencionado: {document}',
      button: 'Responder',
    },
    approvalReceived: {
      head: '{agent} necesita tu aprobación',
      subject: 'Se necesita tu aprobación: {title}',
      button: 'Aprobar o rechazar',
    },
    approvalAssigned: {
      head: '{actor} te ha pasado una solicitud de {agent}',
      subject: 'Se necesita tu aprobación: {title}',
      button: 'Aprobar o rechazar',
    },
    approvalApproved: {
      head: '{actor} ha aprobado una solicitud de {agent}',
      subject: 'Aprobada: {title}',
      button: 'Abrir la solicitud',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} ha rechazado una solicitud de {agent}',
      subject: 'Rechazada: {title}',
      button: 'Abrir la solicitud',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} ya no necesita tu aprobación',
      subject: 'Ya no hace falta: {title}',
      button: 'Abrir la solicitud',
    },
    approvalPassedOn: {
      head: '{person} decide ahora sobre una solicitud de {agent}',
      subject: 'Ahora decide {person}: {title}',
      button: 'Abrir las solicitudes',
      note: DONE,
    },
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
    test: {
      subject: 'Prueba de correo de {site_name}',
      body: 'Si puedes leer esto, el correo de {site_name} funciona.',
      button: '',
    },
  },
};
