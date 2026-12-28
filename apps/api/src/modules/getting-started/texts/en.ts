import type { GuideTexts } from './types';

export const en: GuideTexts = {
  project: {
    name: 'Getting started',
    description: "A short guide to It's a Plan. Delete this project when you no longer need it.",
  },
  initiative: {
    title: "Set up It's a Plan",
    description: [
      'What to do before your team starts working here.',
      'This is a sample initiative. Its progress grows as you complete the issues in it.',
    ],
  },
  cycle: {
    name: 'First two weeks',
    goal: 'Set everything up and start the first real project.',
  },
  checklist: 'Steps',
  issues: (links) => ({
    board: {
      title: 'Get to know the board',
      description: [
        "This project is a short guide to It's a Plan. Each issue is one step, and you can do them in any order.",
        'You are looking at an issue. It has a description, a checklist, and properties such as state, priority and due date. Tick off the steps below as you go.',
        'Some issues have a Docs page attached that explains more. This one has **How everything fits together**: what workspaces, teams and projects are, and where to find their settings.',
        `You can delete this project when you no longer need it. First delete the sample initiative [Set up It's a Plan](${links.initiative}), because it isn't deleted with the project. Then open [your team's projects](${links.teamProjects}) and choose **Delete project**.`,
      ],
      steps: [
        'Drag this issue to In Progress on the board',
        'Set its priority and due date',
        'On the board, press 2 for the table and 1 to come back',
        'Press ⌘K or Ctrl+K and find this issue by its title',
        'Press N and create an issue of your own',
      ],
    },
    signUp: {
      title: 'Choose who can sign up',
      description: [
        'Right now anyone who can open this site can create an account. If your instance is on the internet, change this first.',
        `Open [Authentication](${links.authentication}) to choose who can register, and [Auth provider](${links.authProvider}) to connect Google or single sign-on.`,
        'For everything else you can set up as the instance owner, see the attached page **Settings of the whole instance**.',
      ],
      steps: [
        'Switch registration to Invite only',
        'Connect Google or single sign-on, if your team uses it',
      ],
    },
    email: {
      title: 'Set up email',
      description: [
        "It's a Plan sends email for password resets and invites. Until you set it up, people can't reset a forgotten password, and you have to send invite links yourself.",
        `Open [Email provider](${links.emailProvider}) to add one.`,
      ],
      steps: ['Add an SMTP server or Resend', 'Send a test email'],
    },
    team: {
      title: 'Invite your team',
      description: [
        'People join your team first, then the projects you add them to.',
        `Open [Team members](${links.teamMembers}) to invite someone. If email is not set up yet, copy the invite link and send it to that person privately: anyone who has the link can use it to join.`,
        'Two pages are attached. **People and access** explains which role to give. **Teams: create, leave, delete** helps when one team is not enough.',
      ],
      steps: [
        'Invite a teammate by email or with a link',
        'Add them to a project',
        'Assign them an issue',
      ],
    },
    project: {
      title: 'Create your first project',
      description: [
        'A project holds the work on one product, client or department: its board, docs, cycles and people.',
        'Moving from another tracker? Create the project first, then open **Import/Export** in its settings and bring your issues in.',
        'To change columns, issue types or fields, see the attached page **Make a project fit your work**.',
      ],
      steps: [
        'Press B and create a project for real work',
        'Import issues from your old tracker, if you have one',
      ],
    },
    initiatives: {
      title: 'See how initiatives work',
      description: [
        'An initiative groups issues that lead to one goal, such as a launch. The issues can come from different projects. The initiative shows how much is done and whether you are on time.',
        `This issue belongs to a sample initiative, [Set up It's a Plan](${links.initiative}).`,
      ],
      steps: [
        'Open the initiative this issue belongs to',
        'Look at its progress and health',
        'Create an initiative for a goal of your own',
      ],
    },
    cycles: {
      title: 'See how cycles work',
      description: [
        'A cycle is a fixed period, such as two weeks. The team picks the issues it plans to finish in that time. Unfinished issues can move to the next cycle.',
        'An initiative is about a goal, a cycle is about time. One issue can be in both.',
        `This issue is in a sample cycle, [First two weeks](${links.cycle}).`,
      ],
      steps: [
        'Open the current cycle',
        'Add one more issue to it',
        'Complete this issue and see the progress change',
      ],
    },
    agent: {
      title: 'Add an AI agent',
      description: [
        'You give an agent an issue the way you give it to a teammate. The agent does the work and reports back in the issue.',
        'There are two kinds:',
        `- **Internal** runs here, on a model you choose. Add a key of an AI provider in [Integrations](${links.integrations}) first.\n- **External** runs on your own machine or server, for example Claude Code.`,
        `Open [AI agents](${links.agents}) to create one.`,
        'The attached page **How AI agents work** explains what starts an agent and where to see its work and cost.',
      ],
      steps: [
        'Add an AI provider key, or set up an agent on your own machine',
        'Create the agent and add it to your project',
        'Delegate an issue to it',
      ],
    },
    repository: {
      title: 'Connect a repository (optional)',
      description: [
        "For teams that write code. Skip this if yours doesn't.",
        'Pull requests then show on the issues they belong to. Write `Fixes KEY-123` in a pull request, and that issue closes when the request is merged.',
        'Open **Repositories** in the settings of your project.',
      ],
      steps: [
        'Connect a repository to your project',
        'Merge a pull request and see its issue close',
      ],
    },
  }),
  pages: (links) => ({
    basics: {
      title: 'How everything fits together',
      content: [
        'Everything here is kept on three levels:',
        [
          '- **Workspace** is your whole company.',
          '- **Team** is a group of people and AI agents, and the projects they own.',
          '- **Project** is one stream of work, such as a product or a client. It has its own board, docs and cycles.',
        ],
        '## Who sees what',
        [
          '- People see only the projects they were added to.',
          '- Owners and managers of a team see every project of that team.',
          '- The owner and managers of the workspace see every team and project in it.',
          '- A private page in Docs is seen only by its author and the people they share it with.',
        ],
        '## Where to find the settings',
        [
          '| Settings of | Where to open them |',
          '| --- | --- |',
          '| Your account | Your picture in the top right corner |',
          '| A project | **Project settings** in the menu of the project |',
          '| A team | **Projects** in the sidebar, then the gear next to **Teams** |',
          '| The workspace | The workspace tile in the top left corner, then **Workspace settings** |',
          '| The whole instance | The shield in the bottom left corner. Only the instance owner sees it |',
        ],
      ],
    },
    teams: {
      title: 'Teams: create, leave, delete',
      content: [
        'A team is a group of people with their own projects, AI agents and settings. One team is enough for a small company. Create another when a group needs its own projects and its own managers.',
        '## Create a team',
        [
          '1. Open **Projects** in the sidebar.',
          '2. Press **+** next to **Teams** and enter a name.',
        ],
        `You become the owner of the new team. At first, only the workspace owner can create teams. To let other people do it, change **Who creates teams** in [Workspace settings](${links.workspaceSettings}).`,
        '## Leave a team',
        `Open [the team's settings](${links.teamSettings}) and choose **Leave team**. You also leave all its projects. The last owner cannot leave: make someone else an owner first.`,
        '## Delete a team',
        [
          `1. Delete its [projects](${links.teamProjects}).`,
          `2. Delete its [AI agents](${links.agents}).`,
          `3. Open [the team's settings](${links.teamSettings}) and choose **Delete team**.`,
        ],
        'If the workspace owner deletes the team, its Docs pages are deleted with it. Any other team owner has to move or delete those pages first.',
        'People keep their accounts and their other teams. A deleted team cannot be restored.',
      ],
    },
    access: {
      title: 'People and access',
      content: [
        "Access has two parts: a person's role in the team, and their role in each project.",
        '## Roles in a team',
        [
          '| Role | What they can do |',
          '| --- | --- |',
          '| **Owner** | Runs the team: its name, its roles and who belongs to it. Has full access to every project of the team |',
          '| **Manager** | Creates and manages projects, invites people. Sees every project of the team and can make themselves an owner of any of them |',
          '| **Member** | Works in the projects they were added to |',
        ],
        `You choose the role when you invite someone, and can change it later in [Team members](${links.teamMembers}).`,
        '## Roles in a project',
        'A project role says what a person can do there: for example, edit issues but not change the settings. New people get the **Member** role. It lets them work with issues, initiatives, cycles and docs, but not change how the project is set up.',
        `Need something else, such as read-only access for a client? Create your own role in [Project roles](${links.projectRoles}). Every project of the team can use it.`,
        '## When someone leaves',
        `Remove them in [Team members](${links.teamMembers}). They lose access to all projects of the team. If they are also a manager of the workspace, remove them from **Managers** in [Workspace settings](${links.workspaceSettings}) as well, or they will still see the projects. Their issues stay assigned to them, so hand those over to someone else.`,
      ],
    },
    agents: {
      title: 'How AI agents work',
      content: [
        'An AI agent belongs to a team and works in the projects you add it to, the same way a person does.',
        '## Two kinds of agents',
        [
          `- **Internal** runs here, on a model you choose. It needs a key of an AI provider, which you add in [Integrations](${links.integrations}).`,
          '- **External** runs on your own computer or server, for example Claude Code.',
        ],
        '## What starts an agent',
        [
          '- **Delegation:** choose the agent as the delegate of an issue.',
          '- **Mention:** write @ and its name in a comment on an issue or a page.',
          '- **Chat:** write to it on Home or in a project.',
          '- **Schedule:** give it a task that repeats, in **Schedules** in the menu of the project.',
          "- **Workflow** (in It's a Plan Pro): several agents work in turn, and each passes its result to the next. Set it up in **Workflows** in the menu of the project.",
        ],
        '## What an agent can do',
        'Its role in the project sets the limits, as it does for people. You can also give it:',
        [
          `- [Tools](${links.agentTools}), to use other services.`,
          `- [Skills](${links.agentSkills}), for internal agents: instructions you write once and turn on for several agents.`,
        ],
        '## Check its work and cost',
        [
          `- [Agent sessions](${links.agentRuns}) shows what is running, what is waiting and what failed. You can stop a session there.`,
          `- [Usage](${links.agentUsage}) shows how much the agents spent on models.`,
        ],
      ],
    },
    setup: {
      title: 'Make a project fit your work',
      content: [
        'A new project is ready to use. Change it when you notice something is missing. All of this is in **Project settings**.',
        [
          '| Section | What to use it for |',
          '| --- | --- |',
          '| **General** | Turn off the sections you do not need, such as cycles or notes. Their content is kept |',
          '| **States** | Rename the columns of the board or add your own, such as Review |',
          '| **Issue types** | Separate different kinds of work, such as bugs and features |',
          '| **Labels** | Mark issues by topic, so you can filter them |',
          '| **Custom fields** | Keep your own data on an issue, such as a client or a budget |',
          '| **Issue templates** | Start similar issues from a text you prepared |',
          '| **Actions** | Change several properties of an issue with one button |',
        ],
        '## Start small',
        'Try the first week with the standard columns and two or three labels. Every extra field is one more thing for people to fill in.',
      ],
    },
    instance: {
      title: 'Settings of the whole instance',
      content: [
        'You created the first account, so you are the instance owner. Only you can open these settings: press the shield in the bottom left corner.',
        [
          '| Section | What you decide there |',
          '| --- | --- |',
          `| [Authentication](${links.authentication}) | Who can sign up and how people sign in |`,
          `| [Auth provider](${links.authProvider}) | Sign-in with Google or single sign-on |`,
          `| [Email provider](${links.emailProvider}) | How password resets and invites are sent |`,
          `| [Users](${links.users}) | All accounts: check what people can reach, or delete an account |`,
          `| [System roles](${links.systemRoles}) | The project roles every team gets |`,
          `| [Storage](${links.storage}) | How large files can be, and how much space a project gets |`,
          `| [General](${links.instanceGeneral}) | Public links, API access and limits for AI agents |`,
        ],
        '## Do these first',
        [
          '1. Choose who can sign up, if this site can be reached from the internet.',
          '2. Set up email. Without it, nobody can reset a forgotten password.',
        ],
      ],
    },
    hosting: {
      title: 'Your own server or Cloud',
      content: [
        "You can run It's a Plan on your own server, or we can run it for you in It's a Plan Cloud. You work in the same app either way. The difference is who looks after it.",
        [
          '|  | Your own server | Cloud |',
          '| --- | --- | --- |',
          '| **Server** | You set it up and pay for it | We run it |',
          '| **Updates** | You install them | We install them |',
          '| **Backups** | You set up regular ones. A copy of the database is also saved before an update changes it | We make them every day |',
          '| **Address** | Your own domain | An address such as acme.itsaplan.cloud |',
          '| **Where the data is** | On your server | In a separate database on servers in the EU |',
          '| **People** | No limit | No limit |',
          '| **Storage and agent sessions** | As much as your server can handle | Depends on the plan |',
          '| **Price** | The Community edition is free. Team and Pro are paid, one price for the whole instance | Paid per workspace, with a Team or Pro license included |',
        ],
        'AI agents use your own model keys in both cases, and you pay the AI provider directly.',
        '## Which one to choose',
        [
          '- **Your own server**, if someone on your team can look after it, or your data has to stay with you.',
          '- **Cloud**, if you do not want to deal with servers, updates and backups.',
        ],
        'See the current prices: [Cloud](https://itsaplan.dev/cloud), [Team and Pro for your own server](https://itsaplan.dev/pro).',
      ],
    },
  }),
};
