import type { GuideTexts } from './types';

export const ptBR: GuideTexts = {
  project: {
    name: 'Primeiros passos',
    description:
      "Um guia rápido do It's a Plan. Exclua este projeto quando não precisar mais dele.",
  },
  initiative: {
    title: "Configurar o It's a Plan",
    description: [
      'O que fazer antes de o time começar a trabalhar aqui.',
      'Esta é uma iniciativa de exemplo. O progresso dela aumenta conforme você conclui as issues.',
    ],
  },
  cycle: {
    name: 'As duas primeiras semanas',
    goal: 'Configurar tudo e começar o primeiro projeto de verdade.',
  },
  checklist: 'Passos',
  issues: (links) => ({
    board: {
      title: 'Conheça o quadro',
      description: [
        "Este projeto é um guia rápido do It's a Plan. Cada issue é um passo, e você pode fazê-los em qualquer ordem.",
        'Você está vendo uma issue. Ela tem uma descrição, uma checklist e propriedades como estado, prioridade e data de vencimento. Marque os passos abaixo conforme os conclui.',
        'Algumas issues têm uma página dos Documentos anexada que explica mais. Esta tem **Como tudo se organiza**: o que são workspaces, times e projetos e onde ficam as configurações deles.',
        `Você pode excluir este projeto quando não precisar mais dele. Exclua primeiro a iniciativa de exemplo [Configurar o It's a Plan](${links.initiative}), porque ela não é excluída junto com o projeto. Depois abra os [projetos do seu time](${links.teamProjects}) e escolha **Excluir projeto**.`,
      ],
      steps: [
        'Arraste esta issue para In Progress no quadro',
        'Defina a prioridade e a data de vencimento dela',
        'No quadro, pressione 2 para ver a tabela e 1 para voltar',
        'Pressione ⌘K ou Ctrl+K e encontre esta issue pelo título',
        'Pressione N e crie uma issue sua',
      ],
    },
    signUp: {
      title: 'Escolha quem pode se cadastrar',
      description: [
        'No momento, qualquer pessoa que abrir este site pode criar uma conta. Se a sua instância está na internet, mude isso primeiro.',
        `Abra [Autenticação](${links.authentication}) para escolher quem pode se cadastrar e [Provedor de autenticação](${links.authProvider}) para conectar o Google ou o login único.`,
        'Tudo o mais que você pode configurar como dono da instância está na página anexada **Configurações de toda a instância**.',
      ],
      steps: [
        'Mude o cadastro para “Somente convite”',
        'Conecte o Google ou o login único, se o seu time usa',
      ],
    },
    email: {
      title: 'Configure o e-mail',
      description: [
        "O It's a Plan envia e-mails para redefinir senhas e para convites. Até você configurar isso, ninguém consegue redefinir uma senha esquecida, e os links de convite precisam ser enviados por você.",
        `Abra [Provedor de e-mail](${links.emailProvider}) para adicionar um.`,
      ],
      steps: ['Adicione um servidor SMTP ou o Resend', 'Envie um e-mail de teste'],
    },
    team: {
      title: 'Convide seu time',
      description: [
        'Cada pessoa entra primeiro no seu time e depois nos projetos em que você a adicionar.',
        `Abra [Membros do time](${links.teamMembers}) para convidar alguém. Se o e-mail ainda não estiver configurado, copie o link de convite e envie a essa pessoa em particular: qualquer um que tenha o link pode usá-lo para entrar.`,
        'Há duas páginas anexadas. **Pessoas e acesso** explica qual função dar a cada pessoa. **Times: criar, sair, excluir** ajuda quando um time só não basta.',
      ],
      steps: [
        'Convide alguém do time por e-mail ou com um link',
        'Adicione essa pessoa a um projeto',
        'Atribua uma issue a ela',
      ],
    },
    project: {
      title: 'Crie seu primeiro projeto',
      description: [
        'Um projeto reúne o trabalho de um produto, cliente ou departamento: o quadro, os documentos, os ciclos e as pessoas.',
        'Está vindo de outra ferramenta? Crie o projeto primeiro, depois abra **Importar/Exportar** nas configurações dele e traga suas issues.',
        'Para mudar colunas, tipos de issue ou campos, veja a página anexada **Ajuste um projeto ao seu trabalho**.',
      ],
      steps: [
        'Pressione B e crie um projeto para o trabalho de verdade',
        'Importe as issues da sua ferramenta antiga, se você tiver uma',
      ],
    },
    initiatives: {
      title: 'Veja como funcionam as iniciativas',
      description: [
        'Uma iniciativa agrupa as issues que levam a um mesmo objetivo, como um lançamento. As issues podem vir de projetos diferentes. A iniciativa mostra quanto já foi feito e se você está no prazo.',
        `Esta issue faz parte de uma iniciativa de exemplo: [Configurar o It's a Plan](${links.initiative}).`,
      ],
      steps: [
        'Abra a iniciativa da qual esta issue faz parte',
        'Veja o progresso e a saúde dela',
        'Crie uma iniciativa para um objetivo seu',
      ],
    },
    cycles: {
      title: 'Veja como funcionam os ciclos',
      description: [
        'Um ciclo é um período fixo, por exemplo duas semanas. O time escolhe as issues que planeja concluir nesse tempo. As que não forem concluídas podem ir para o próximo ciclo.',
        'Uma iniciativa trata de um objetivo, um ciclo trata do tempo. Uma issue pode estar nos dois.',
        `Esta issue está em um ciclo de exemplo: [As duas primeiras semanas](${links.cycle}).`,
      ],
      steps: [
        'Abra o ciclo atual',
        'Adicione mais uma issue a ele',
        'Conclua esta issue e veja o progresso mudar',
      ],
    },
    agent: {
      title: 'Adicione um agente de IA',
      description: [
        'Você passa uma issue para um agente como passa para alguém do time. O agente faz o trabalho e presta contas na issue.',
        'Há dois tipos:',
        `- **Interno**: roda aqui, no modelo que você escolher. Antes, adicione a chave de um provedor de IA em [Integrações](${links.integrations}).\n- **Externo**: roda na sua máquina ou no seu servidor, por exemplo o Claude Code.`,
        `Abra [Agentes de IA](${links.agents}) para criar um.`,
        'A página anexada **Como os agentes de IA trabalham** explica o que inicia um agente e onde ver o trabalho e o custo dele.',
      ],
      steps: [
        'Adicione a chave de um provedor de IA ou configure um agente na sua máquina',
        'Crie o agente e adicione-o ao seu projeto',
        'Delegue uma issue a ele',
      ],
    },
    repository: {
      title: 'Conecte um repositório (opcional)',
      description: [
        'Para times que escrevem código. Se o seu não escreve, pule esta issue.',
        'Os pull requests passam a aparecer nas issues a que se referem. Escreva `Fixes KEY-123` em um pull request, e essa issue é fechada quando ele é mesclado.',
        'Abra **Repositórios** nas configurações do seu projeto.',
      ],
      steps: [
        'Conecte um repositório ao seu projeto',
        'Mescle um pull request e veja a issue dele ser fechada',
      ],
    },
  }),
  pages: (links) => ({
    basics: {
      title: 'Como tudo se organiza',
      content: [
        'Aqui tudo fica em três níveis:',
        [
          '- **Workspace** é a sua empresa inteira.',
          '- **Time** é um grupo de pessoas e agentes de IA, com os projetos deles.',
          '- **Projeto** é uma frente de trabalho, como um produto ou um cliente. Tem seu próprio quadro, documentos e ciclos.',
        ],
        '## Quem vê o quê',
        [
          '- Os membros veem só os projetos em que foram adicionados.',
          '- Os donos e gerentes de um time veem todos os projetos dele.',
          '- O dono e os gerentes do workspace veem todos os times e projetos dele.',
          '- Uma página privada dos Documentos só é vista por quem a criou e pelas pessoas com quem foi compartilhada.',
        ],
        '## Onde ficam as configurações',
        [
          '| Configurações | Onde abrir |',
          '| --- | --- |',
          '| Da sua conta | Sua foto, no canto superior direito |',
          '| De um projeto | **Configurações do projeto**, no menu do projeto |',
          '| De um time | **Projetos**, na barra lateral, e depois a engrenagem ao lado de **Equipes** |',
          '| Do workspace | O bloco do workspace, no canto superior esquerdo, e depois **Configurações do workspace** |',
          '| De toda a instância | O escudo, no canto inferior esquerdo. Só o dono da instância vê |',
        ],
      ],
    },
    teams: {
      title: 'Times: criar, sair, excluir',
      content: [
        'Um time é um grupo de pessoas com seus próprios projetos, agentes de IA e configurações. Para uma empresa pequena, um time basta. Crie outro quando um grupo precisar dos próprios projetos e dos próprios gerentes.',
        '## Criar um time',
        [
          '1. Abra **Projetos** na barra lateral.',
          '2. Clique em **+** ao lado de **Equipes** e digite um nome.',
        ],
        `Você vira o dono do novo time. No começo, só o dono do workspace pode criar times. Para liberar isso a outras pessoas, mude **Quem cria times** em [Configurações do workspace](${links.workspaceSettings}).`,
        '## Sair de um time',
        `Abra as [configurações do time](${links.teamSettings}) e escolha **Sair do time**. Você também sai de todos os projetos dele. O último dono não pode sair: antes, torne outra pessoa dona.`,
        '## Excluir um time',
        [
          `1. Exclua os [projetos](${links.teamProjects}) dele.`,
          `2. Exclua os [agentes de IA](${links.agents}) dele.`,
          `3. Abra as [configurações do time](${links.teamSettings}) e escolha **Excluir equipe**.`,
        ],
        'Se quem exclui o time é o dono do workspace, as páginas do time nos Documentos são excluídas junto. Qualquer outro dono do time precisa mover ou excluir essas páginas antes.',
        'As pessoas mantêm a conta e os outros times. Um time excluído não pode ser restaurado.',
      ],
    },
    access: {
      title: 'Pessoas e acesso',
      content: [
        'O acesso tem duas partes: a função da pessoa no time e a função dela em cada projeto.',
        '## Funções no time',
        [
          '| Função | O que pode fazer |',
          '| --- | --- |',
          '| **Dono** | Cuida do time: o nome, as funções e quem faz parte. Tem acesso total a todos os projetos do time |',
          '| **Gerente** | Cria e gerencia projetos e convida pessoas. Vê todos os projetos do time e pode se tornar dono de qualquer um deles |',
          '| **Membro** | Trabalha nos projetos em que foi adicionado |',
        ],
        `Você escolhe a função ao convidar alguém e pode mudá-la depois em [Membros do time](${links.teamMembers}).`,
        '## Funções no projeto',
        'A função de projeto define o que a pessoa pode fazer ali: por exemplo, editar issues, mas não mudar as configurações. Quem chega recebe a função **Member**. Com ela dá para trabalhar com issues, iniciativas, ciclos e documentos, mas não mudar a configuração do projeto.',
        `Precisa de outra coisa, como acesso só de leitura para um cliente? Crie sua própria função em [Funções de projeto](${links.projectRoles}). Todos os projetos do time podem usá-la.`,
        '## Quando alguém sai',
        `Remova a pessoa em [Membros do time](${links.teamMembers}). Ela perde o acesso a todos os projetos do time. Se ela também for gestora do workspace, remova-a de **Gestores** em [Configurações do workspace](${links.workspaceSettings}), senão ela continuará vendo os projetos. As issues dela continuam atribuídas a ela, então passe-as para outra pessoa.`,
      ],
    },
    agents: {
      title: 'Como os agentes de IA trabalham',
      content: [
        'Um agente de IA faz parte de um time e trabalha nos projetos em que você o adiciona, do mesmo jeito que uma pessoa.',
        '## Dois tipos de agentes',
        [
          `- **Interno**: roda aqui, no modelo que você escolher. Ele precisa da chave de um provedor de IA, que você adiciona em [Integrações](${links.integrations}).`,
          '- **Externo**: roda no seu computador ou servidor, por exemplo o Claude Code.',
        ],
        '## O que inicia um agente',
        [
          '- **Delegação:** escolha o agente como delegado de uma issue.',
          '- **Menção:** escreva @ e o nome dele em um comentário de uma issue ou página.',
          '- **Chat:** escreva para ele no Início ou em um projeto.',
          '- **Agendamento:** dê a ele uma tarefa que se repete, em **Agendamentos**, no menu do projeto.',
          "- **Fluxo** (no It's a Plan Pro): vários agentes trabalham em sequência, e cada um passa o resultado para o próximo. Configure em **Fluxos**, no menu do projeto.",
        ],
        '## O que um agente pode fazer',
        'A função dele no projeto define os limites, como acontece com as pessoas. Você também pode dar a ele:',
        [
          `- [Ferramentas](${links.agentTools}), para usar outros serviços.`,
          `- [Habilidades](${links.agentSkills}), para agentes internos: instruções que você escreve uma vez e ativa em vários agentes.`,
        ],
        '## Acompanhar o trabalho e o custo',
        [
          `- [Execuções de agentes](${links.agentRuns}) mostra o que está rodando, o que está esperando e o que falhou. Dá para parar uma execução ali.`,
          `- [Consumo](${links.agentUsage}) mostra quanto os agentes gastaram com modelos.`,
        ],
      ],
    },
    setup: {
      title: 'Ajuste um projeto ao seu trabalho',
      content: [
        'Um projeto novo já está pronto para uso. Mude-o quando notar que falta algo. Tudo isso fica em **Configurações do projeto**.',
        [
          '| Seção | Para que serve |',
          '| --- | --- |',
          '| **Geral** | Desativar as seções de que você não precisa, como ciclos ou notas. O conteúdo delas é mantido |',
          '| **Estados** | Renomear as colunas do quadro ou adicionar as suas, por exemplo Review |',
          '| **Tipos de issue** | Separar tipos de trabalho diferentes, como bugs e novos recursos |',
          '| **Etiquetas** | Marcar as issues por assunto, para poder filtrá-las |',
          '| **Campos personalizados** | Guardar seus próprios dados em uma issue, como um cliente ou um orçamento |',
          '| **Modelos de issue** | Começar issues parecidas a partir de um texto pronto |',
          '| **Ações** | Mudar várias propriedades de uma issue com um botão |',
        ],
        '## Comece com pouco',
        'Na primeira semana, use as colunas padrão e duas ou três etiquetas. Cada campo a mais é algo a mais para as pessoas preencherem.',
      ],
    },
    instance: {
      title: 'Configurações de toda a instância',
      content: [
        'Você criou a primeira conta, então é o dono da instância. Só você pode abrir estas configurações: clique no escudo, no canto inferior esquerdo.',
        [
          '| Seção | O que se decide ali |',
          '| --- | --- |',
          `| [Autenticação](${links.authentication}) | Quem pode se cadastrar e como as pessoas entram |`,
          `| [Provedor de autenticação](${links.authProvider}) | Entrada com o Google ou login único |`,
          `| [Provedor de e-mail](${links.emailProvider}) | Como são enviados os convites e as redefinições de senha |`,
          `| [Usuários](${links.users}) | Todas as contas: ver o que cada pessoa acessa ou excluir uma conta |`,
          `| [Funções do sistema](${links.systemRoles}) | As funções de projeto que todo time recebe |`,
          `| [Armazenamento](${links.storage}) | O tamanho máximo dos arquivos e quanto espaço cada projeto recebe |`,
          `| [Geral](${links.instanceGeneral}) | Links públicos, acesso à API e limites para agentes de IA |`,
        ],
        '## Faça isto primeiro',
        [
          '1. Escolha quem pode se cadastrar, se este site pode ser acessado pela internet.',
          '2. Configure o e-mail. Sem ele, ninguém consegue redefinir uma senha esquecida.',
        ],
      ],
    },
    hosting: {
      title: 'Seu servidor ou Cloud',
      content: [
        "Você pode rodar o It's a Plan no seu próprio servidor, ou nós cuidamos disso no It's a Plan Cloud. O aplicativo é o mesmo. A diferença é quem cuida dele.",
        [
          '|  | Seu servidor | Cloud |',
          '| --- | --- | --- |',
          '| **Servidor** | Você configura e paga | Nós cuidamos |',
          '| **Atualizações** | Você instala | Nós instalamos |',
          '| **Backups** | Os regulares, você configura. Uma cópia do banco de dados também é salva antes de uma atualização alterá-lo | Fazemos todos os dias |',
          '| **Endereço** | Seu próprio domínio | Um endereço como acme.itsaplan.cloud |',
          '| **Onde ficam os dados** | No seu servidor | Em um banco de dados separado, em servidores na UE |',
          '| **Pessoas** | Sem limite | Sem limite |',
          '| **Armazenamento e execuções de agentes** | O quanto seu servidor aguentar | Depende do plano |',
          '| **Preço** | A edição Community é gratuita. Team e Pro são pagas, com um preço único para toda a instância | Cobrança por workspace, com uma licença Team ou Pro incluída |',
        ],
        'Nos dois casos, os agentes de IA usam suas próprias chaves, e você paga direto ao provedor de IA.',
        '## Qual escolher',
        [
          '- **Seu servidor**, se alguém do time pode cuidar dele ou se os dados precisam ficar com você.',
          '- **Cloud**, se você não quer lidar com servidores, atualizações e backups.',
        ],
        'Preços atuais: [Cloud](https://itsaplan.dev/cloud), [Team e Pro para o seu servidor](https://itsaplan.dev/pro).',
      ],
    },
  }),
};
