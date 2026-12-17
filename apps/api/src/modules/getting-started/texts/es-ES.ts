import type { GuideTexts } from './types';

export const esES: GuideTexts = {
  project: {
    name: 'Primeros pasos',
    description: "Una guía breve de It's a Plan. Elimina este proyecto cuando ya no lo necesites.",
  },
  initiative: {
    title: "Configurar It's a Plan",
    description: [
      'Qué hacer antes de que tu equipo empiece a trabajar aquí.',
      'Esta es una iniciativa de ejemplo. Su progreso aumenta a medida que completas sus tickets.',
    ],
  },
  cycle: {
    name: 'Las dos primeras semanas',
    goal: 'Configurarlo todo y empezar el primer proyecto real.',
  },
  checklist: 'Pasos',
  issues: (links) => ({
    board: {
      title: 'Conoce el tablero',
      description: [
        "Este proyecto es una guía breve de It's a Plan. Cada ticket es un paso y puedes hacerlos en cualquier orden.",
        'Estás viendo un ticket. Tiene una descripción, una lista de verificación y propiedades como el estado, la prioridad y la fecha de vencimiento. Marca los pasos de abajo a medida que los hagas.',
        'Algunos tickets tienen adjunta una página de Documentos que explica más. Este tiene **Cómo se organiza todo**: qué son los espacios de trabajo, los equipos y los proyectos, y dónde están sus ajustes.',
        `Puedes eliminar este proyecto cuando ya no lo necesites. Elimina primero la iniciativa de ejemplo [Configurar It's a Plan](${links.initiative}), porque no se elimina con el proyecto. Después abre los [proyectos de tu equipo](${links.teamProjects}) y elige **Eliminar proyecto**.`,
      ],
      steps: [
        'Arrastra este ticket a In Progress en el tablero',
        'Ponle prioridad y fecha de vencimiento',
        'En el tablero, pulsa 2 para ver la tabla y 1 para volver',
        'Pulsa ⌘K o Ctrl+K y busca este ticket por su título',
        'Pulsa N y crea un ticket propio',
      ],
    },
    signUp: {
      title: 'Elige quién puede registrarse',
      description: [
        'Ahora mismo, cualquiera que abra este sitio puede crear una cuenta. Si tu instancia está en internet, cambia esto primero.',
        `Abre [Autenticación](${links.authentication}) para elegir quién puede registrarse y [Proveedor de autenticación](${links.authProvider}) para conectar Google o el inicio de sesión único.`,
        'Todo lo demás que puedes configurar como propietario de la instancia está en la página adjunta **Ajustes de toda la instancia**.',
      ],
      steps: [
        'Cambia el registro a «Solo con invitación»',
        'Conecta Google o el inicio de sesión único, si tu equipo lo usa',
      ],
    },
    email: {
      title: 'Configura el correo',
      description: [
        "It's a Plan envía correos para restablecer contraseñas y para las invitaciones. Hasta que lo configures, nadie puede restablecer una contraseña olvidada y tienes que enviar tú los enlaces de invitación.",
        `Abre [Proveedor de correo](${links.emailProvider}) para añadir uno.`,
      ],
      steps: ['Añade un servidor SMTP o Resend', 'Envía un correo de prueba'],
    },
    team: {
      title: 'Invita a tu equipo',
      description: [
        'Cada persona se une primero a tu equipo y después a los proyectos a los que la añadas.',
        `Abre [Miembros del equipo](${links.teamMembers}) para invitar a alguien. Si el correo aún no está configurado, copia el enlace de invitación y envíaselo a esa persona en privado: cualquiera que tenga el enlace puede usarlo para unirse.`,
        'Hay dos páginas adjuntas. **Personas y acceso** explica qué rol dar a cada persona. **Equipos: crear, abandonar, eliminar** te ayuda cuando un equipo no basta.',
      ],
      steps: [
        'Invita a alguien de tu equipo por correo o con un enlace',
        'Añade a esa persona a un proyecto',
        'Asígnale un ticket',
      ],
    },
    project: {
      title: 'Crea tu primer proyecto',
      description: [
        'Un proyecto reúne el trabajo de un producto, un cliente o un departamento: su tablero, sus documentos, sus ciclos y sus personas.',
        '¿Vienes de otra herramienta? Crea primero el proyecto, abre después **Importar/Exportar** en sus ajustes y trae tus tickets.',
        'Para cambiar las columnas, los tipos de ticket o los campos, consulta la página adjunta **Adapta un proyecto a tu trabajo**.',
      ],
      steps: [
        'Pulsa B y crea un proyecto para trabajo real',
        'Importa los tickets de tu herramienta anterior, si tienes una',
      ],
    },
    initiatives: {
      title: 'Descubre cómo funcionan las iniciativas',
      description: [
        'Una iniciativa agrupa los tickets que llevan a un mismo objetivo, como un lanzamiento. Los tickets pueden ser de distintos proyectos. La iniciativa muestra cuánto está hecho y si vas a tiempo.',
        `Este ticket pertenece a una iniciativa de ejemplo: [Configurar It's a Plan](${links.initiative}).`,
      ],
      steps: [
        'Abre la iniciativa a la que pertenece este ticket',
        'Mira su progreso y su salud',
        'Crea una iniciativa para un objetivo propio',
      ],
    },
    cycles: {
      title: 'Descubre cómo funcionan los ciclos',
      description: [
        'Un ciclo es un periodo fijo, por ejemplo dos semanas. El equipo elige los tickets que planea terminar en ese tiempo. Los que queden sin terminar pueden pasar al siguiente ciclo.',
        'Una iniciativa trata de un objetivo; un ciclo, del tiempo. Un ticket puede estar en ambos.',
        `Este ticket está en un ciclo de ejemplo: [Las dos primeras semanas](${links.cycle}).`,
      ],
      steps: [
        'Abre el ciclo actual',
        'Añádele otro ticket',
        'Completa este ticket y mira cómo cambia el progreso',
      ],
    },
    agent: {
      title: 'Añade un agente de IA',
      description: [
        'A un agente le das un ticket igual que a alguien de tu equipo. El agente hace el trabajo e informa en el ticket.',
        'Hay dos tipos:',
        `- **Interno**: funciona aquí, con el modelo que elijas. Añade primero la clave de un proveedor de IA en [Integraciones](${links.integrations}).\n- **Externo**: funciona en tu equipo o servidor, por ejemplo Claude Code.`,
        `Abre [Agentes de IA](${links.agents}) para crear uno.`,
        'La página adjunta **Cómo trabajan los agentes de IA** explica qué pone en marcha a un agente y dónde ver su trabajo y su coste.',
      ],
      steps: [
        'Añade la clave de un proveedor de IA o configura un agente en tu ordenador',
        'Crea el agente y añádelo a tu proyecto',
        'Delégale un ticket',
      ],
    },
    repository: {
      title: 'Conecta un repositorio (opcional)',
      description: [
        'Para equipos que escriben código. Si el tuyo no lo hace, omite este ticket.',
        'Las pull requests aparecen entonces en los tickets a los que corresponden. Escribe `Fixes KEY-123` en una pull request y ese ticket se cierra cuando se fusiona.',
        'Abre **Repositorios** en los ajustes de tu proyecto.',
      ],
      steps: [
        'Conecta un repositorio a tu proyecto',
        'Fusiona una pull request y mira cómo se cierra su ticket',
      ],
    },
  }),
  pages: (links) => ({
    basics: {
      title: 'Cómo se organiza todo',
      content: [
        'Aquí todo se reparte en tres niveles:',
        [
          '- **Espacio de trabajo**: toda tu empresa.',
          '- **Equipo**: un grupo de personas y agentes de IA, con sus proyectos.',
          '- **Proyecto**: una línea de trabajo, por ejemplo un producto o un cliente. Tiene su tablero, sus documentos y sus ciclos.',
        ],
        '## Quién ve qué',
        [
          '- Los miembros solo ven los proyectos a los que se les ha añadido.',
          '- Los propietarios y administradores de un equipo ven todos sus proyectos.',
          '- El propietario y los administradores del espacio de trabajo ven todos sus equipos y proyectos.',
          '- Una página privada de Documentos solo la ven su autor y las personas con quienes la comparte.',
        ],
        '## Dónde están los ajustes',
        [
          '| Ajustes de | Dónde abrirlos |',
          '| --- | --- |',
          '| Tu cuenta | Tu foto, arriba a la derecha |',
          '| Un proyecto | **Ajustes del proyecto**, en el menú del proyecto |',
          '| Un equipo | **Proyectos**, en la barra lateral, y después el engranaje junto a **Equipos** |',
          '| El espacio de trabajo | El icono del espacio de trabajo, arriba a la izquierda, y después **Ajustes del espacio de trabajo** |',
          '| Toda la instancia | El escudo, abajo a la izquierda. Solo lo ve el propietario de la instancia |',
        ],
      ],
    },
    teams: {
      title: 'Equipos: crear, abandonar, eliminar',
      content: [
        'Un equipo es un grupo de personas con sus propios proyectos, agentes de IA y ajustes. A una empresa pequeña le basta con uno. Crea otro cuando un grupo necesite sus propios proyectos y sus propios administradores.',
        '## Crear un equipo',
        [
          '1. Abre **Proyectos** en la barra lateral.',
          '2. Pulsa **+** junto a **Equipos** y escribe un nombre.',
        ],
        `Pasas a ser el propietario del nuevo equipo. Al principio, solo el propietario del espacio de trabajo puede crear equipos. Para permitírselo a otras personas, cambia **Quién crea equipos** en [Ajustes del espacio de trabajo](${links.workspaceSettings}).`,
        '## Abandonar un equipo',
        `Abre los [ajustes del equipo](${links.teamSettings}) y elige **Abandonar el equipo**. También dejas todos sus proyectos. El último propietario no puede irse: antes tiene que nombrar a otro.`,
        '## Eliminar un equipo',
        [
          `1. Elimina sus [proyectos](${links.teamProjects}).`,
          `2. Elimina sus [agentes de IA](${links.agents}).`,
          `3. Abre los [ajustes del equipo](${links.teamSettings}) y elige **Eliminar equipo**.`,
        ],
        'Si el equipo lo elimina el propietario del espacio de trabajo, sus páginas de Documentos se eliminan con él. Cualquier otro propietario del equipo tiene que mover o eliminar antes esas páginas.',
        'Las personas conservan su cuenta y sus otros equipos. Un equipo eliminado no se puede recuperar.',
      ],
    },
    access: {
      title: 'Personas y acceso',
      content: [
        'El acceso tiene dos partes: el rol de una persona en el equipo y su rol en cada proyecto.',
        '## Roles en un equipo',
        [
          '| Rol | Qué puede hacer |',
          '| --- | --- |',
          '| **Propietario** | Dirige el equipo: su nombre, sus roles y quién forma parte de él. Tiene acceso completo a todos los proyectos del equipo |',
          '| **Administrador** | Crea y gestiona proyectos e invita a personas. Ve todos los proyectos del equipo y puede hacerse propietario de cualquiera de ellos |',
          '| **Miembro** | Trabaja en los proyectos a los que se le ha añadido |',
        ],
        `El rol se elige al invitar a alguien y se puede cambiar después en [Miembros del equipo](${links.teamMembers}).`,
        '## Roles en un proyecto',
        'El rol de proyecto define qué puede hacer una persona en él: por ejemplo, editar tickets pero no cambiar los ajustes. Las personas nuevas reciben el rol **Member**. Les permite trabajar con tickets, iniciativas, ciclos y documentos, pero no cambiar la configuración del proyecto.',
        `¿Necesitas otra cosa, como acceso de solo lectura para un cliente? Crea tu propio rol en [Roles del proyecto](${links.projectRoles}). Pueden usarlo todos los proyectos del equipo.`,
        '## Cuando alguien se va',
        `Quita a esa persona en [Miembros del equipo](${links.teamMembers}). Pierde el acceso a todos los proyectos del equipo. Si también es responsable del espacio de trabajo, quítala además de **Responsables** en [Ajustes del espacio de trabajo](${links.workspaceSettings}); si no, seguirá viendo los proyectos. Sus tickets siguen asignados a su nombre, así que pásaselos a otra persona.`,
      ],
    },
    agents: {
      title: 'Cómo trabajan los agentes de IA',
      content: [
        'Un agente de IA pertenece a un equipo y trabaja en los proyectos a los que lo añades, igual que una persona.',
        '## Dos tipos de agentes',
        [
          `- **Interno**: funciona aquí, con el modelo que elijas. Necesita la clave de un proveedor de IA, que se añade en [Integraciones](${links.integrations}).`,
          '- **Externo**: funciona en tu ordenador o servidor, por ejemplo Claude Code.',
        ],
        '## Qué pone en marcha a un agente',
        [
          '- **Delegación:** elige al agente como delegado de un ticket.',
          '- **Mención:** escribe @ y su nombre en un comentario de un ticket o una página.',
          '- **Chat:** escríbele desde Inicio o en un proyecto.',
          '- **Programación:** dale una tarea que se repita en **Tareas programadas**, en el menú del proyecto.',
          "- **Flujo** (en It's a Plan Pro): varios agentes trabajan por turnos y cada uno pasa su resultado al siguiente. Configúralo en **Flujos**, en el menú del proyecto.",
        ],
        '## Qué puede hacer un agente',
        'Los límites los pone su rol en el proyecto, como a las personas. También puedes darle:',
        [
          `- [Herramientas](${links.agentTools}), para usar otros servicios.`,
          `- [Habilidades](${links.agentSkills}), para los agentes internos: instrucciones que escribes una vez y activas en varios agentes.`,
        ],
        '## Comprobar su trabajo y su coste',
        [
          `- [Ejecuciones de agentes](${links.agentRuns}) muestra qué está en marcha, qué espera y qué ha fallado. Desde ahí puedes detener una ejecución.`,
          `- [Consumo](${links.agentUsage}) muestra cuánto han gastado los agentes en modelos.`,
        ],
      ],
    },
    setup: {
      title: 'Adapta un proyecto a tu trabajo',
      content: [
        'Un proyecto nuevo está listo para usarse. Cámbialo cuando notes que falta algo. Todo esto está en **Ajustes del proyecto**.',
        [
          '| Sección | Para qué sirve |',
          '| --- | --- |',
          '| **General** | Desactivar las secciones que no necesitas, como los ciclos o las notas. Su contenido se conserva |',
          '| **Estados** | Cambiar el nombre de las columnas del tablero o añadir las tuyas, por ejemplo Review |',
          '| **Tipos de ticket** | Separar distintos tipos de trabajo, como errores y funciones nuevas |',
          '| **Etiquetas** | Marcar los tickets por tema para poder filtrarlos |',
          '| **Campos personalizados** | Guardar tus propios datos en un ticket, como un cliente o un presupuesto |',
          '| **Plantillas de ticket** | Empezar tickets parecidos con un texto ya preparado |',
          '| **Acciones** | Cambiar varias propiedades de un ticket con un solo botón |',
        ],
        '## Empieza con poco',
        'La primera semana, usa las columnas estándar y dos o tres etiquetas. Cada campo adicional es algo más que rellenar.',
      ],
    },
    instance: {
      title: 'Ajustes de toda la instancia',
      content: [
        'Has creado la primera cuenta, así que eres el propietario de la instancia. Solo tú puedes abrir estos ajustes: pulsa el escudo, abajo a la izquierda.',
        [
          '| Sección | Qué se decide ahí |',
          '| --- | --- |',
          `| [Autenticación](${links.authentication}) | Quién puede registrarse y cómo se inicia sesión |`,
          `| [Proveedor de autenticación](${links.authProvider}) | El acceso con Google o el inicio de sesión único |`,
          `| [Proveedor de correo](${links.emailProvider}) | Cómo se envían los restablecimientos de contraseña y las invitaciones |`,
          `| [Usuarios](${links.users}) | Todas las cuentas: ver a qué tiene acceso cada persona o eliminar una cuenta |`,
          `| [Roles del sistema](${links.systemRoles}) | Los roles de proyecto que recibe cada equipo |`,
          `| [Almacenamiento](${links.storage}) | Qué tamaño pueden tener los archivos y cuánto espacio recibe un proyecto |`,
          `| [General](${links.instanceGeneral}) | Enlaces públicos, acceso a la API y límites para los agentes de IA |`,
        ],
        '## Haz esto primero',
        [
          '1. Elige quién puede registrarse, si este sitio es accesible desde internet.',
          '2. Configura el correo. Sin él, nadie puede restablecer una contraseña olvidada.',
        ],
      ],
    },
    hosting: {
      title: 'Tu servidor o Cloud',
      content: [
        "Puedes tener It's a Plan en tu propio servidor, o podemos encargarnos nosotros en It's a Plan Cloud. La aplicación es la misma. La diferencia es quién se ocupa de ella.",
        [
          '|  | Tu servidor | Cloud |',
          '| --- | --- | --- |',
          '| **Servidor** | Lo configuras y lo pagas tú | Nos ocupamos nosotros |',
          '| **Actualizaciones** | Las instalas tú | Las instalamos nosotros |',
          '| **Copias de seguridad** | Las periódicas las configuras tú. Además, se guarda una copia de la base de datos antes de que una actualización la cambie | Las hacemos cada día |',
          '| **Dirección** | Tu propio dominio | Una dirección como acme.itsaplan.cloud |',
          '| **Dónde están los datos** | En tu servidor | En una base de datos separada, en servidores de la UE |',
          '| **Personas** | Sin límite | Sin límite |',
          '| **Almacenamiento y ejecuciones de agentes** | Lo que aguante tu servidor | Depende del plan |',
          '| **Precio** | La edición Community es gratuita. Team y Pro son de pago, con un precio único para toda la instancia | Se paga por espacio de trabajo, con una licencia Team o Pro incluida |',
        ],
        'En ambos casos, los agentes de IA usan tus propias claves y pagas directamente al proveedor de IA.',
        '## Cuál elegir',
        [
          '- **Tu servidor**, si alguien de tu equipo puede ocuparse de él o tus datos tienen que quedarse en tu empresa.',
          '- **Cloud**, si no quieres ocuparte de servidores, actualizaciones y copias de seguridad.',
        ],
        'Precios actuales: [Cloud](https://itsaplan.dev/cloud), [Team y Pro para tu servidor](https://itsaplan.dev/pro).',
      ],
    },
  }),
};
