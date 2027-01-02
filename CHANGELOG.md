# Changelog

## [2.3.1](https://github.com/croffasia/itsaplan/compare/v2.3.0...v2.3.1) (2027-01-02)


### Bug Fixes

* **api:** a boolean custom field no longer stores "false" as true ([#1459](https://github.com/croffasia/itsaplan/issues/1459)) ([293f3e2](https://github.com/croffasia/itsaplan/commit/293f3e2bacc428d8579d995369a209468225777c))
* **api:** a custom field that is not a select no longer stores options ([#1460](https://github.com/croffasia/itsaplan/issues/1460)) ([0225963](https://github.com/croffasia/itsaplan/commit/022596381522a31229bdb8b3c069cb72d9042db7))
* **api:** a label of another project stores no issue change ([#1447](https://github.com/croffasia/itsaplan/issues/1447)) ([88910e9](https://github.com/croffasia/itsaplan/commit/88910e9f17caa01e4b42d60ab54da639cb9b322c))
* **api:** a long issue title no longer fails with a 500 ([#1461](https://github.com/croffasia/itsaplan/issues/1461)) ([130e48e](https://github.com/croffasia/itsaplan/commit/130e48ea1df88405605796a30d3ac6de32e9a1e7))
* **api:** a partial checklist reorder keeps the rows it left out last ([#1563](https://github.com/croffasia/itsaplan/issues/1563)) ([271e384](https://github.com/croffasia/itsaplan/commit/271e3841ff8dd7df8ec989c6c4374e50eda7f332))
* **api:** a project keeps a single default issue type ([#1448](https://github.com/croffasia/itsaplan/issues/1448)) ([99eebfe](https://github.com/croffasia/itsaplan/commit/99eebfe48f3d587b873649097c90e89e5fe76032))
* **api:** a repeated select option no longer loses the selection ([#1462](https://github.com/croffasia/itsaplan/issues/1462)) ([b5c8535](https://github.com/croffasia/itsaplan/commit/b5c85352e2b3fa6f4d32bfcd3a11f20607df89f4))
* **api:** auto-archive counts comments and work logs as activity ([#1453](https://github.com/croffasia/itsaplan/issues/1453)) ([21ce744](https://github.com/croffasia/itsaplan/commit/21ce744deac384e2c02cb3f76110131f7ac71434))
* **api:** deleting an issue type, label or label group the project does not have answers 404 ([#1566](https://github.com/croffasia/itsaplan/issues/1566)) ([449bfc9](https://github.com/croffasia/itsaplan/commit/449bfc9dbe2b9c64fd06d7dee9ad9d3f91a11045))
* **api:** issue template routes declare and name their duplicate 409 ([#1565](https://github.com/croffasia/itsaplan/issues/1565)) ([d42e173](https://github.com/croffasia/itsaplan/commit/d42e173f154f715cfb6739631e58f5c99b79b702))
* **api:** label edits made at once no longer merge or drop the label set ([#1564](https://github.com/croffasia/itsaplan/issues/1564)) ([a111d26](https://github.com/croffasia/itsaplan/commit/a111d26cfc358df3845084bc9bad7179dcb4c932))
* **api:** subtask close rules skip an issue in another project ([#1454](https://github.com/croffasia/itsaplan/issues/1454)) ([2186ea0](https://github.com/croffasia/itsaplan/commit/2186ea0f1e413882ac8860ee01219ed24781abcf))
* renaming a checklist item is recorded in the activity feed ([#1608](https://github.com/croffasia/itsaplan/issues/1608)) ([cd00a40](https://github.com/croffasia/itsaplan/commit/cd00a40c489bd293aa2ef883131aa80143ca752f))
* replace the Egyptian dialect with Modern Standard Arabic ([#1763](https://github.com/croffasia/itsaplan/issues/1763)) ([9d76aef](https://github.com/croffasia/itsaplan/commit/9d76aef65793e5ed0177dc52b59b000a65cf9a95))
* the issue picker applies its search caps within the workspace ([#1622](https://github.com/croffasia/itsaplan/issues/1622)) ([cc596b8](https://github.com/croffasia/itsaplan/commit/cc596b83b1dec7d3c4f059b8c3effe6e2bd9f433))
* **web:** a refused file no longer stops the rest of an upload ([#1540](https://github.com/croffasia/itsaplan/issues/1540)) ([bb73465](https://github.com/croffasia/itsaplan/commit/bb734652af1c3c8c5e1876961d26a692c5ab9955))
* **web:** a sticky note keeps its checklist when it becomes an issue ([#1538](https://github.com/croffasia/itsaplan/issues/1538)) ([702b6ea](https://github.com/croffasia/itsaplan/commit/702b6ea28b34fa512ad13d3479fe35a5c4fd622b))
* **web:** a sticky note with a long first line becomes an issue again ([#1770](https://github.com/croffasia/itsaplan/issues/1770)) ([27b950b](https://github.com/croffasia/itsaplan/commit/27b950b9058fe5544b35fe04605a93547d2a1171))
* **web:** an emptied issue title shows the saved title again ([#1536](https://github.com/croffasia/itsaplan/issues/1536)) ([44ae51a](https://github.com/croffasia/itsaplan/commit/44ae51a3f010e9fc10f208d1772bdcfd38f44c97))
* **web:** copy actions on an issue say when the copy fails ([#1539](https://github.com/croffasia/itsaplan/issues/1539)) ([0512310](https://github.com/croffasia/itsaplan/commit/0512310167ace1fa734fb1b6d7dbcbaa68738c9a))
* **web:** every copy button works over plain http ([#1771](https://github.com/croffasia/itsaplan/issues/1771)) ([3a92331](https://github.com/croffasia/itsaplan/commit/3a923313911b255587878bf15519c1286d763b79))
* **web:** live refresh updates the time log of an issue ([#1541](https://github.com/croffasia/itsaplan/issues/1541)) ([930aac8](https://github.com/croffasia/itsaplan/commit/930aac8ee4b410d2279d6ef13654f0210b2bfaa7))
* **web:** picking labels quickly keeps every pick ([#1537](https://github.com/croffasia/itsaplan/issues/1537)) ([800ffc8](https://github.com/croffasia/itsaplan/commit/800ffc8d319aa49784cc9d343bc6bf63063d2a53))

## [2.3.0](https://github.com/croffasia/itsaplan/compare/v2.2.0...v2.3.0) (2026-12-31)


### Features

* add a team timezone for cycles and accept issues in past cycles ([#1456](https://github.com/croffasia/itsaplan/issues/1456)) ([769d75b](https://github.com/croffasia/itsaplan/commit/769d75bf3e8309fd5d7a57277436bb1c326c4349))
* add Dialog option to Open issues in account preference ([#1359](https://github.com/croffasia/itsaplan/issues/1359)) ([107bf96](https://github.com/croffasia/itsaplan/commit/107bf96340efa7f99be3dcbbe8c4111608b513c2))
* add Facebook tools for agents to publish on a Page, manage comments and read insights ([#1457](https://github.com/croffasia/itsaplan/issues/1457)) ([6a6bb92](https://github.com/croffasia/itsaplan/commit/6a6bb927d403d792992c182e65526d3db8a2d733))
* add internal comments and separate role permissions for comments and attachments ([#1496](https://github.com/croffasia/itsaplan/issues/1496)) ([7488ef8](https://github.com/croffasia/itsaplan/commit/7488ef831509a5f77e97740290a1ddc230e3cf50))
* add rolling due date filters to saved views ([#1364](https://github.com/croffasia/itsaplan/issues/1364)) ([c78120a](https://github.com/croffasia/itsaplan/commit/c78120ac3d962cd33ed025c475f254577c80a70e))
* add YouTube tools for agents to publish videos and manage comments, playlists, captions and analytics ([#1452](https://github.com/croffasia/itsaplan/issues/1452)) ([9edd65a](https://github.com/croffasia/itsaplan/commit/9edd65aab4ead9d7c34c64036063643a60784726))
* **agent-tools:** add LinkedIn tools for profiles and company Pages ([#1518](https://github.com/croffasia/itsaplan/issues/1518)) ([3aac25e](https://github.com/croffasia/itsaplan/commit/3aac25e67eb800e83cdfe504154909af7076f195))
* share agent skills across teams in a workspace ([#1355](https://github.com/croffasia/itsaplan/issues/1355)) ([39d38c2](https://github.com/croffasia/itsaplan/commit/39d38c2f679cf04cd6193af3b43f7c5a5d654c17))
* **web:** create issues from links, photos and files shared to the installed app ([#1342](https://github.com/croffasia/itsaplan/issues/1342)) ([ba2e344](https://github.com/croffasia/itsaplan/commit/ba2e34445ac9b6345d28b2fc19f41cab886e4241))
* **web:** group Kanban cards by parent issue ([#1390](https://github.com/croffasia/itsaplan/issues/1390)) ([4a35d07](https://github.com/croffasia/itsaplan/commit/4a35d078c7a34e8e8680ce31a55599ee800e5e7c))
* **web:** let an edition add main tabs to the home page ([#1503](https://github.com/croffasia/itsaplan/issues/1503)) ([6e05605](https://github.com/croffasia/itsaplan/commit/6e05605f5ca6267ebeb6ac0d993c765a8bf53798))
* **web:** link empty sections and settings to the documentation ([#1395](https://github.com/croffasia/itsaplan/issues/1395)) ([f8b3258](https://github.com/croffasia/itsaplan/commit/f8b32580be75b64ba19ce42bda87baec9e6d60c3))


### Improvements

* filter issues by initiative label and open linked initiatives ([#1357](https://github.com/croffasia/itsaplan/issues/1357)) ([2ae0e10](https://github.com/croffasia/itsaplan/commit/2ae0e1071b48a3492237f6a4434ccb82153a585a))
* resume external agent sessions across issue, document and initiative runs ([#1348](https://github.com/croffasia/itsaplan/issues/1348)) ([02b6b5c](https://github.com/croffasia/itsaplan/commit/02b6b5c0375c0e8211bdc634859df9dc8b212188))
* **web:** add one-click MCP setup for Claude, Grok Build and VS Code ([#1384](https://github.com/croffasia/itsaplan/issues/1384)) ([a8f669a](https://github.com/croffasia/itsaplan/commit/a8f669aa69abbca9584414969341fbbafab117b9))
* **web:** add several members to a project at once ([#1358](https://github.com/croffasia/itsaplan/issues/1358)) ([ffe0331](https://github.com/croffasia/itsaplan/commit/ffe03318318f19e14cf7eeeacd6a5e71241e0e49))
* **web:** open workspace and team settings menus from a button on small screens ([#1396](https://github.com/croffasia/itsaplan/issues/1396)) ([c4bfb95](https://github.com/croffasia/itsaplan/commit/c4bfb95dd04a73c8fbea0c57fed393a928ff6d26))


### Bug Fixes

* **agent-tools:** reject forge URLs that point to another repository ([#1437](https://github.com/croffasia/itsaplan/issues/1437)) ([b01f965](https://github.com/croffasia/itsaplan/commit/b01f965fd6e576a93e2c0be24e21e7d71976f99f))
* **agents:** preserve shared issue threads when deleting schedules ([#1432](https://github.com/croffasia/itsaplan/issues/1432)) ([a7bc6fe](https://github.com/croffasia/itsaplan/commit/a7bc6fe3eb3c4aadd659b337399ffe0623ff8f57))
* **agents:** prevent repeated tool calls, keep approval schedules and refresh waiting attempts ([#1387](https://github.com/croffasia/itsaplan/issues/1387)) ([4981824](https://github.com/croffasia/itsaplan/commit/49818249a7b359b849b86e26fb903c8bdd560b36))
* **api:** a GitHub skill import keeps references with spaces or accents ([#1473](https://github.com/croffasia/itsaplan/issues/1473)) ([f403b82](https://github.com/croffasia/itsaplan/commit/f403b8244031c6011853718558ad7c79ae558291))
* **api:** a project name over 60 characters is refused ([#1464](https://github.com/croffasia/itsaplan/issues/1464)) ([d331eea](https://github.com/croffasia/itsaplan/commit/d331eeaaab9f44cd1e9c332436efa4cc8004b275))
* **api:** a restored subpage stays under its private parent ([#1485](https://github.com/croffasia/itsaplan/issues/1485)) ([c600a3c](https://github.com/croffasia/itsaplan/commit/c600a3c126b09955ae906696eb8716e17cf56c57))
* **api:** an abandoned chat answer in a locked workspace now fails ([#1469](https://github.com/croffasia/itsaplan/issues/1469)) ([4a5c390](https://github.com/croffasia/itsaplan/commit/4a5c390ed63eae2062a660c47a44e71127673d08))
* **api:** an import skips a row whose date is not a real day ([#1449](https://github.com/croffasia/itsaplan/issues/1449)) ([211a187](https://github.com/croffasia/itsaplan/commit/211a1873a27b064dd4a20194a6898bfd4e348ffa))
* **api:** an overlapping credential edit no longer restores an old token ([#1471](https://github.com/croffasia/itsaplan/issues/1471)) ([55fbbdd](https://github.com/croffasia/itsaplan/commit/55fbbdd4ade99ddc51bf8e4cdea34561a2865f16))
* **api:** approval cards tell what a comment delete and a page archive do ([#1477](https://github.com/croffasia/itsaplan/issues/1477)) ([70a2030](https://github.com/croffasia/itsaplan/commit/70a203008677779f9f0d194a4ee7d5572a9db088))
* **api:** deleting a chat cancels its pending approval requests ([#1444](https://github.com/croffasia/itsaplan/issues/1444)) ([409000a](https://github.com/croffasia/itsaplan/commit/409000aa08a2bf341dc6ab5d3116fdb23f77457a))
* **api:** keep a project owner during concurrent membership changes ([#1362](https://github.com/croffasia/itsaplan/issues/1362)) ([279ae7e](https://github.com/croffasia/itsaplan/commit/279ae7edee70805bf87dd9e8aa82e598f5236887))
* **api:** keep cycle reports on UTC day boundaries ([#1389](https://github.com/croffasia/itsaplan/issues/1389)) ([25d783d](https://github.com/croffasia/itsaplan/commit/25d783d280b5b8e38d5dec2e6c874edda1b67b8a))
* **api:** let agents on OpenAI models clear issue fields ([#1347](https://github.com/croffasia/itsaplan/issues/1347)) ([ca740bb](https://github.com/croffasia/itsaplan/commit/ca740bb3310fca2a99c24611948224895adc068d))
* **api:** outline requests told under issue comments in an initiative ([#1478](https://github.com/croffasia/itsaplan/issues/1478)) ([f4fadc8](https://github.com/croffasia/itsaplan/commit/f4fadc8e9389d39792fce28b0e9ea388d87c7ecc))
* **api:** preserve concurrent issue changes during cycle rollover ([#1392](https://github.com/croffasia/itsaplan/issues/1392)) ([d00a9a5](https://github.com/croffasia/itsaplan/commit/d00a9a56df142d1f89cdae8b7230bb55e9572291))
* **api:** recheck workspace contents before deletion ([#1438](https://github.com/croffasia/itsaplan/issues/1438)) ([680c44a](https://github.com/croffasia/itsaplan/commit/680c44aceff8f0e64e630bd47df6a7aedbdb9593))
* **api:** restoring a page in a project copy restores its subpages ([#1494](https://github.com/croffasia/itsaplan/issues/1494)) ([70e072d](https://github.com/croffasia/itsaplan/commit/70e072d2b1b4f636d1d26c8a48d8f4fdffa6dc03))
* **api:** sending back an agent's projects as read no longer answers 403 ([#1470](https://github.com/croffasia/itsaplan/issues/1470)) ([4ab1103](https://github.com/croffasia/itsaplan/commit/4ab1103f437c0b22ba30fd25877ac4ce3b547401))
* **api:** skills import from a GitHub branch whose name has a slash ([#1474](https://github.com/croffasia/itsaplan/issues/1474)) ([e17a598](https://github.com/croffasia/itsaplan/commit/e17a598099268ddad4dccc2900f89198fce3aaa4))
* **api:** team and workspace Docs of a locked workspace answer 403 ([#1466](https://github.com/croffasia/itsaplan/issues/1466)) ([8ee0fda](https://github.com/croffasia/itsaplan/commit/8ee0fdac601f5df42caf5ebf45d6d3c5044d5c83))
* **api:** template import refuses positions the database cannot store ([#1463](https://github.com/croffasia/itsaplan/issues/1463)) ([6921852](https://github.com/croffasia/itsaplan/commit/69218521d37e6bd1bde80f82cabfd901b78b23fd))
* **api:** the paged member list no longer repeats or skips a member ([#1458](https://github.com/croffasia/itsaplan/issues/1458)) ([1bf8e73](https://github.com/croffasia/itsaplan/commit/1bf8e73f18d2e9405145cf6b7e313bdcf3e5a063))
* **api:** two overlapping key rotations no longer list an agent twice ([#1472](https://github.com/croffasia/itsaplan/issues/1472)) ([ba4e722](https://github.com/croffasia/itsaplan/commit/ba4e7229959e2b358cacd47d0f924f9a1f976a1f))
* **api:** use UTC day boundaries for burnup charts ([#1360](https://github.com/croffasia/itsaplan/issues/1360)) ([65644b3](https://github.com/croffasia/itsaplan/commit/65644b32651191c04719a4a1979670a198f71839))
* correct imported links, files, dates, watchers and cycles, and skip subtask rules when off ([#1379](https://github.com/croffasia/itsaplan/issues/1379)) ([8d8b9c2](https://github.com/croffasia/itsaplan/commit/8d8b9c2524d63258dbe6529ed7cac5531383c85b))
* **cycles:** count hidden issues on deletion and measure completed plans ([#1435](https://github.com/croffasia/itsaplan/issues/1435)) ([744e2eb](https://github.com/croffasia/itsaplan/commit/744e2eb76dec5d70d291756c89e3d7b3bbe330e0))
* **docs:** revoke the public link before opening the people picker ([#1436](https://github.com/croffasia/itsaplan/issues/1436)) ([1d14eba](https://github.com/croffasia/itsaplan/commit/1d14eba43385acbb40efbb1a44d3ff5b2e0b9325))
* **editor:** preserve block content in Markdown tables ([#1433](https://github.com/croffasia/itsaplan/issues/1433)) ([dcaeeb0](https://github.com/croffasia/itsaplan/commit/dcaeeb0997cc183bb0b19233d4c4cb1ceb3480f8))
* initiative owner pills offer active people and name any owner ([#1489](https://github.com/croffasia/itsaplan/issues/1489)) ([7506677](https://github.com/croffasia/itsaplan/commit/75066774a698e8cea6525004cee6af8d95bdfcf3))
* open Docs screens follow a change to who may edit them ([#1484](https://github.com/croffasia/itsaplan/issues/1484)) ([bcf3bce](https://github.com/croffasia/itsaplan/commit/bcf3bce047e4df14d2e8f1b2644041adfebffacf))
* read all Plane list pages and preserve import job controls ([#1439](https://github.com/croffasia/itsaplan/issues/1439)) ([ca8253d](https://github.com/croffasia/itsaplan/commit/ca8253d2d67ede6bc66f5f3477fde737c57d2721))
* the Docs archive list names who archived each page ([#1483](https://github.com/croffasia/itsaplan/issues/1483)) ([25bb235](https://github.com/croffasia/itsaplan/commit/25bb235bca3265a44096aa8a0caeec82c0efd054))
* the move dialog and move_issue describe what a move keeps ([#1475](https://github.com/croffasia/itsaplan/issues/1475)) ([c5c19ad](https://github.com/croffasia/itsaplan/commit/c5c19ad42b97836477018d991d7c15615fb8623c))
* update markdown-it to 14.5.0 and ws to 8.23.4 ([#1501](https://github.com/croffasia/itsaplan/issues/1501)) ([cf03507](https://github.com/croffasia/itsaplan/commit/cf03507980b636cc2c90029a82c2770e4ec09349))
* **web:** a chat approval card goes on after a call that was cut off ([#1480](https://github.com/croffasia/itsaplan/issues/1480)) ([7670b84](https://github.com/croffasia/itsaplan/commit/7670b84e6320e951a41a7f88030d92ecaaf22a0c))
* **web:** approval sections count requests beyond the loaded page ([#1479](https://github.com/croffasia/itsaplan/issues/1479)) ([fb8cea5](https://github.com/croffasia/itsaplan/commit/fb8cea5bacfc80026905a014f2e2b8ea3cc336cc))
* **web:** chat with an endpoint agent no longer waits for a runner ([#1488](https://github.com/croffasia/itsaplan/issues/1488)) ([27e0158](https://github.com/croffasia/itsaplan/commit/27e01587cc7894d68c704b7a62b7900be00e9fc1))
* **web:** prevent duplicate view saves and stale redirects ([#1356](https://github.com/croffasia/itsaplan/issues/1356)) ([e3c0ed1](https://github.com/croffasia/itsaplan/commit/e3c0ed1093f2fb45d9c7c83be22dc92c18b11018))
* **web:** the rail's AI Team mark stays live on project pages ([#1482](https://github.com/croffasia/itsaplan/issues/1482)) ([8afbfac](https://github.com/croffasia/itsaplan/commit/8afbfac9976af64f6c0eb414b681d8de231b357c))


### Refactoring

* let a build replace workspace deletion ([#1502](https://github.com/croffasia/itsaplan/issues/1502)) ([222cfde](https://github.com/croffasia/itsaplan/commit/222cfdebc629cf957fc96ebc919dde22a3828614))


### Chores

* **runner:** bump version to 0.12.2 ([#1626](https://github.com/croffasia/itsaplan/issues/1626)) ([4791d81](https://github.com/croffasia/itsaplan/commit/4791d8180f3168eef1d7c378e081902b8e6ea5b9))

## [2.2.0](https://github.com/croffasia/itsaplan/compare/v2.1.0...v2.2.0) (2026-12-28)


### Features

* **api:** add signed single-use HTTP upload URLs for MCP attachments ([#1317](https://github.com/croffasia/itsaplan/issues/1317)) ([abf0fd3](https://github.com/croffasia/itsaplan/commit/abf0fd3b2579f2935cfbee0f70686f07b0289dfd))
* **api:** page through project issues with startingAfter ([#1294](https://github.com/croffasia/itsaplan/issues/1294)) ([8df5ebb](https://github.com/croffasia/itsaplan/commit/8df5ebb101d1ca922b4f1ee523164ea498657029))
* **api:** tell an external agent's runner who asked for the run ([#1309](https://github.com/croffasia/itsaplan/issues/1309)) ([1b783ea](https://github.com/croffasia/itsaplan/commit/1b783eaa23e5c5e1aeee5c8fbb14976723defd61))
* **api:** turn project features on and off over MCP ([#1305](https://github.com/croffasia/itsaplan/issues/1305)) ([3dd546d](https://github.com/croffasia/itsaplan/commit/3dd546d03dee7212371002761722d3434ade29f4))
* give internal agents a separate wait limit for the first model output ([#1340](https://github.com/croffasia/itsaplan/issues/1340)) ([16f38b2](https://github.com/croffasia/itsaplan/commit/16f38b29f64d482f15713a1fb41d2ddf1e45e525))
* let extensions add notification kinds and limit who sees their agent runs ([#1290](https://github.com/croffasia/itsaplan/issues/1290)) ([dd2740f](https://github.com/croffasia/itsaplan/commit/dd2740f05da7c4c9bd0a4340dc52afce3019cfb0))
* let people approve agent actions before they run ([#1293](https://github.com/croffasia/itsaplan/issues/1293)) ([4bf4a9f](https://github.com/croffasia/itsaplan/commit/4bf4a9f7c46fd3a941594c34dc14ac847a424369))
* set the email provider and Telegram bot per workspace ([#1284](https://github.com/croffasia/itsaplan/issues/1284)) ([bf413d2](https://github.com/croffasia/itsaplan/commit/bf413d2c798e36b66be2c275a02292e173ca203d))
* show optional image previews on Kanban cards and table rows ([#1341](https://github.com/croffasia/itsaplan/issues/1341)) ([d509b49](https://github.com/croffasia/itsaplan/commit/d509b49b10d4c88b80edc71ea60169a1aa254ea6))
* **web:** copy an issue link with its title ([#1343](https://github.com/croffasia/itsaplan/issues/1343)) ([792f141](https://github.com/croffasia/itsaplan/commit/792f1410ae36c33e005719c64e80312d5f9dba08))
* **web:** fold groups, set them apart as blocks and keep the current one in view ([#1280](https://github.com/croffasia/itsaplan/issues/1280)) ([5b7e478](https://github.com/croffasia/itsaplan/commit/5b7e4783296994e61ec79be8b7eb3b52ce6683ab))
* **web:** support multiline work log notes ([#1298](https://github.com/croffasia/itsaplan/issues/1298)) ([b98a4d7](https://github.com/croffasia/itsaplan/commit/b98a4d70e9890e0abfd6e45f8e2a79c46e8d0767))
* **worker:** import each issue's status history from Linear ([#1273](https://github.com/croffasia/itsaplan/issues/1273)) ([ad1e2f0](https://github.com/croffasia/itsaplan/commit/ad1e2f025956a25cc0fb530b0f4d292d1c2457cb))


### Improvements

* a role gets work item settings only together with work items ([#1334](https://github.com/croffasia/itsaplan/issues/1334)) ([c18865f](https://github.com/croffasia/itsaplan/commit/c18865fa1a73ce68c3490a4856290e8eee40e3a3))
* a role without work items no longer opens views, cycles and dashboards ([#1333](https://github.com/croffasia/itsaplan/issues/1333)) ([3b19f6b](https://github.com/croffasia/itsaplan/commit/3b19f6bc282e30950bc56308dbd948a19ba1d25d))
* **api:** list a short MCP tool catalog by default and add tool titles and change hints ([#1287](https://github.com/croffasia/itsaplan/issues/1287)) ([12dbc6e](https://github.com/croffasia/itsaplan/commit/12dbc6eb2f8b6758d5a558989c05979ac053d7e5))
* enter time estimates in days, limit logged time per day and keep what is typed in issue properties ([#1299](https://github.com/croffasia/itsaplan/issues/1299)) ([461e00b](https://github.com/croffasia/itsaplan/commit/461e00b6a416e303b9a6ea545b97f25ee605bee1))
* guide people through empty pages and keep Home chat to one workspace ([#1269](https://github.com/croffasia/itsaplan/issues/1269)) ([ad90f68](https://github.com/croffasia/itsaplan/commit/ad90f685c2186cd83ceb343b95261cba76a474ff))
* include time entries and totals in project JSON exports ([#1339](https://github.com/croffasia/itsaplan/issues/1339)) ([d52724d](https://github.com/croffasia/itsaplan/commit/d52724df0b2bed2bc6f63316ba9219f1ad929da7))
* make notifications say what happened, where and what to do ([#1296](https://github.com/croffasia/itsaplan/issues/1296)) ([3bd2b10](https://github.com/croffasia/itsaplan/commit/3bd2b103b6ec23c319842590849c472b9350d154))
* record a pull request closed without merging in the activity ([#1329](https://github.com/croffasia/itsaplan/issues/1329)) ([1f7d04f](https://github.com/croffasia/itsaplan/commit/1f7d04f36d6b40a576cd9ab803897031760d9f39))
* redesign the public links page and close a sidebar panel from its icon ([#1274](https://github.com/croffasia/itsaplan/issues/1274)) ([a9050a0](https://github.com/croffasia/itsaplan/commit/a9050a055f7f73a02e3a372e300366801c142f94))
* rename agent runs to agent sessions and open an agent's settings from the AI Team panel ([#1291](https://github.com/croffasia/itsaplan/issues/1291)) ([a8183a9](https://github.com/croffasia/itsaplan/commit/a8183a9f312df0bb46e0a057f217751afdaf6ca9))
* set role permissions by level and manage project roles from team members ([#1278](https://github.com/croffasia/itsaplan/issues/1278)) ([5125ed7](https://github.com/croffasia/itsaplan/commit/5125ed78013ee76ac49b1ac3dcc4477914c29e97))
* **web:** fuzzy search for sections in the command palette ([#1264](https://github.com/croffasia/itsaplan/issues/1264)) ([11d1f86](https://github.com/croffasia/itsaplan/commit/11d1f868f03c0b305e7b7b18806cada9977c9380))
* **web:** make boards faster and cards easier to read, keep group headers in view and drop issues anywhere in a group ([#1297](https://github.com/croffasia/itsaplan/issues/1297)) ([b5ca012](https://github.com/croffasia/itsaplan/commit/b5ca012095b5cc66fb5bae3332bceaec6de5e2c6))
* **web:** put search, filter and a create plus in one header on list pages ([#1281](https://github.com/croffasia/itsaplan/issues/1281)) ([4c8d010](https://github.com/croffasia/itsaplan/commit/4c8d010f83403ddfdf6c3efef07daebf2a54f2dc))
* **web:** set a custom status order per view ([#1350](https://github.com/croffasia/itsaplan/issues/1350)) ([6328ccd](https://github.com/croffasia/itsaplan/commit/6328ccd1f8df825b4cb00c00e6d1db8bff7f3afc))
* **web:** show the exact date and time on every relative time ([#1308](https://github.com/croffasia/itsaplan/issues/1308)) ([b1bebd0](https://github.com/croffasia/itsaplan/commit/b1bebd0361147781841931c97c9193795c785f4f))
* **web:** show the team and project in the header of every dialog ([#1310](https://github.com/croffasia/itsaplan/issues/1310)) ([3660e1d](https://github.com/croffasia/itsaplan/commit/3660e1db4fc7cc57e9d5830b09492bae4eac3d71))
* **web:** use Vazirmatn for the Persian interface ([#1349](https://github.com/croffasia/itsaplan/issues/1349)) ([5347bef](https://github.com/croffasia/itsaplan/commit/5347bef93198168bfabb0684fc9b634cc77e4caf))


### Bug Fixes

* **agent-tools:** post GitLab quick actions in agents' texts as plain text ([#1320](https://github.com/croffasia/itsaplan/issues/1320)) ([939579d](https://github.com/croffasia/itsaplan/commit/939579dd457677f7f18af79170d9eca60d5df140))
* **agents:** let internal agents send null to clear a field ([#1276](https://github.com/croffasia/itsaplan/issues/1276)) ([33e8577](https://github.com/croffasia/itsaplan/commit/33e85772f85efc9d773f6972e1264b47ccec9239))
* **api:** a schedule whose agent changes can no longer run ([#693](https://github.com/croffasia/itsaplan/issues/693)) ([bdba5f1](https://github.com/croffasia/itsaplan/commit/bdba5f11b4476622dde78b4fe88599c29f08f009))
* **api:** deduplicate pending approvals and resume sessions with the latest decisions ([#1315](https://github.com/croffasia/itsaplan/issues/1315)) ([6036ad4](https://github.com/croffasia/itsaplan/commit/6036ad4669369c78dd97991cf13753bb9b3a5b69))
* **api:** ignore stale pull request events and resolve moved issue references once ([#1338](https://github.com/croffasia/itsaplan/issues/1338)) ([d6119d8](https://github.com/croffasia/itsaplan/commit/d6119d8355b17532d70fa41af860386192eadef9))
* **api:** keep a closed or merged pull request's state when it is edited ([#1328](https://github.com/croffasia/itsaplan/issues/1328)) ([dc7cd13](https://github.com/croffasia/itsaplan/commit/dc7cd1369d2005103b0da37159181ebd49e5d27e))
* **api:** prevent stale saves from overwriting notification settings ([#1314](https://github.com/croffasia/itsaplan/issues/1314)) ([54e963a](https://github.com/croffasia/itsaplan/commit/54e963ad161e18b4802c235b5a88cc18d9f45a42))
* **api:** remove the empty value Gemini rejects from the issue list tool ([#1319](https://github.com/croffasia/itsaplan/issues/1319)) ([3925d67](https://github.com/croffasia/itsaplan/commit/3925d6786c8453f2888d297fa504788456c53c3c))
* **api:** show members only the agent projects and fields they can reach ([#1292](https://github.com/croffasia/itsaplan/issues/1292)) ([1fabba8](https://github.com/croffasia/itsaplan/commit/1fabba81ef4b856a0f8a9b8bf72a88618f868b10))
* **db:** keep a team's mail account when its owner does not own the workspace ([#1321](https://github.com/croffasia/itsaplan/issues/1321)) ([f2dbb4d](https://github.com/croffasia/itsaplan/commit/f2dbb4d5b53892b14c272073ba287b6a5c2e5b53))
* keep concurrent worklog edits within the daily limit ([#1312](https://github.com/croffasia/itsaplan/issues/1312)) ([47b4108](https://github.com/croffasia/itsaplan/commit/47b4108af60442098dd84210798f1b5500029271))
* keep the server responsive when many requests arrive at once ([#1268](https://github.com/croffasia/itsaplan/issues/1268)) ([928921d](https://github.com/croffasia/itsaplan/commit/928921d8bd247b961bfba9301ff47b7bb9237a43))
* let a build require AI models to be on the public internet ([#1327](https://github.com/croffasia/itsaplan/issues/1327)) ([805d48a](https://github.com/croffasia/itsaplan/commit/805d48ab6b245009f5c675e180060ecd75eb7ba8))
* list a team's initiative only in the projects that hold its issues ([#1279](https://github.com/croffasia/itsaplan/issues/1279)) ([ae163d4](https://github.com/croffasia/itsaplan/commit/ae163d4433dc5fae9efce33168717c964f433f09))
* refuse an unknown priority instead of saving it ([#1325](https://github.com/croffasia/itsaplan/issues/1325)) ([d93283f](https://github.com/croffasia/itsaplan/commit/d93283fbf7ac3c741a287c57bb6de99235b9f6ff))
* reject impossible dates like 2027-02-30 with 400 not 500 ([#1326](https://github.com/croffasia/itsaplan/issues/1326)) ([cdc8881](https://github.com/croffasia/itsaplan/commit/cdc88817d0a2518beecbe2e8612e4eb8f32b8bd0))
* require sign-in to open agent chat files and translate the table import card ([#1288](https://github.com/croffasia/itsaplan/issues/1288)) ([4bd51c6](https://github.com/croffasia/itsaplan/commit/4bd51c606a9b6b213ce6e10df5a23515a3a556e1))
* **runner:** preserve final answers after tool calls and retry result delivery ([#1336](https://github.com/croffasia/itsaplan/issues/1336)) ([1b94828](https://github.com/croffasia/itsaplan/commit/1b94828ea934bbb33a189e80cd05ce51d24231d6))
* **runner:** separate Claude Code's text blocks with a blank line ([#1330](https://github.com/croffasia/itsaplan/issues/1330)) ([529b89c](https://github.com/croffasia/itsaplan/commit/529b89c41accdfb0161131bc9aaee33343856a88))
* show all of an agent's text on the approval card and refuse an action it no longer has ([#1322](https://github.com/croffasia/itsaplan/issues/1322)) ([745bedc](https://github.com/croffasia/itsaplan/commit/745bedc1b837a785d10a6b8d5f8cb3701eb793f9))
* update dependencies to close security advisories ([#1270](https://github.com/croffasia/itsaplan/issues/1270)) ([55e84ed](https://github.com/croffasia/itsaplan/commit/55e84edecb4f503eac6e05a82809e0672e8db688))
* **web:** keep Kanban drops off cards behind pinned columns and project zones ([#1316](https://github.com/croffasia/itsaplan/issues/1316)) ([5b43c51](https://github.com/croffasia/itsaplan/commit/5b43c5110c798d5e5c0ab7ab25ce4b7819b1f58e))
* **web:** keep newer Docs comment drafts and prevent duplicate keyboard submissions ([#1337](https://github.com/croffasia/itsaplan/issues/1337)) ([d5217e2](https://github.com/croffasia/itsaplan/commit/d5217e2476358d8b01e1e4bce10738c06b40e725))
* **web:** make keyboard shortcuts work in every keyboard layout and show them correctly in right-to-left languages ([#1286](https://github.com/croffasia/itsaplan/issues/1286)) ([0563c93](https://github.com/croffasia/itsaplan/commit/0563c9338e3a3810bdf5da9601e7e13e479c7e6f))
* **web:** show rows on a public timeline at once, align dialog titles in right-to-left languages and fit the public links columns ([#1285](https://github.com/croffasia/itsaplan/issues/1285)) ([ca6876a](https://github.com/croffasia/itsaplan/commit/ca6876a786bf59c6f38c913fc7e8c6cc618b1567))
* **web:** stop the sign-in page from reloading itself and say when it needs HTTPS ([#1311](https://github.com/croffasia/itsaplan/issues/1311)) ([d505400](https://github.com/croffasia/itsaplan/commit/d505400b9d934058b071e2bff025f038fb67d4b4))
* **web:** translate the password hint and the lead and cycle time hints ([#1289](https://github.com/croffasia/itsaplan/issues/1289)) ([15519a4](https://github.com/croffasia/itsaplan/commit/15519a46074cfe0c8f38e614f94c701940a7b310))
* **worker:** keep imports consistent when issues move or columns disappear ([#1313](https://github.com/croffasia/itsaplan/issues/1313)) ([74d9fb2](https://github.com/croffasia/itsaplan/commit/74d9fb24b37c46c374d803f86023e0317ff736b5))


### Documentation

* refresh the README with a new banner, tour and plan sections ([#1318](https://github.com/croffasia/itsaplan/issues/1318)) ([723efb5](https://github.com/croffasia/itsaplan/commit/723efb5cdaa618b72c826be9d4dc916debc703dc))
* say when denial of service is a security issue ([#1351](https://github.com/croffasia/itsaplan/issues/1351)) ([aa4b87a](https://github.com/croffasia/itsaplan/commit/aa4b87a202763943094770ffec73c67a1f863c8d))


### Tests

* **api:** cover public links for a role without work items ([#1335](https://github.com/croffasia/itsaplan/issues/1335)) ([9354f8f](https://github.com/croffasia/itsaplan/commit/9354f8f1ab26a21132cf00933be7058dbb7a2bd4))
* **api:** give the moved agent memory test more time on CI ([#1352](https://github.com/croffasia/itsaplan/issues/1352)) ([c35d82e](https://github.com/croffasia/itsaplan/commit/c35d82ecdecc115a5b10336baf4514f29ef0ced1))
* **api:** give the raised-maximum run timeout test a wider budget ([#1307](https://github.com/croffasia/itsaplan/issues/1307)) ([299d340](https://github.com/croffasia/itsaplan/commit/299d34098c5de665f2bbbb94af091156b309f360))


### Chores

* **api:** update model prices ([#1353](https://github.com/croffasia/itsaplan/issues/1353)) ([e62ea77](https://github.com/croffasia/itsaplan/commit/e62ea77d3d1c3a65dc6f890813c9177fa8d905a7))
* **runner:** bump version to 0.12.1 ([#1368](https://github.com/croffasia/itsaplan/issues/1368)) ([98765d9](https://github.com/croffasia/itsaplan/commit/98765d92ebcbb91a018b94c2a9daf8e67c2a5a7b))
* update the security-audit skill to Cloudflare's current version ([#1295](https://github.com/croffasia/itsaplan/issues/1295)) ([89cf61c](https://github.com/croffasia/itsaplan/commit/89cf61c9b6080e5710feeb3cfb87f748e2c75ee0))

## [2.1.0](https://github.com/croffasia/itsaplan/compare/v2.0.0...v2.1.0) (2026-12-21)


### Features

* dashboard widgets for cycles, people load, initiatives and text, with heights that follow their content and drawings of locked report widgets ([#1217](https://github.com/croffasia/itsaplan/issues/1217)) ([442866f](https://github.com/croffasia/itsaplan/commit/442866f06be267d7c70baa6804a9d9432ed54096))
* discussions on issues, Docs pages and initiatives, and page version comparison ([#1228](https://github.com/croffasia/itsaplan/issues/1228)) ([13f8bac](https://github.com/croffasia/itsaplan/commit/13f8bacc991e9d3c46d4aefefe925ea28cfe865a))
* import a whole Linear team, keeping its issue numbers and its projects as initiatives ([#1239](https://github.com/croffasia/itsaplan/issues/1239)) ([e999ce9](https://github.com/croffasia/itsaplan/commit/e999ce95b439820f09e0bb5807c3a5089f60d4dd))
* let each person turn off the what's new screen ([#1253](https://github.com/croffasia/itsaplan/issues/1253)) ([b2e6478](https://github.com/croffasia/itsaplan/commit/b2e6478c2ae918697eadd40811d5050e846c990e))
* show external agents' steps and count their model calls in AI usage ([#1219](https://github.com/croffasia/itsaplan/issues/1219)) ([8b7430a](https://github.com/croffasia/itsaplan/commit/8b7430a4c954f7c084bf49e6767600fd147c5e55))


### Improvements

* offer the three most chatted-with agents in a new chat ([#1226](https://github.com/croffasia/itsaplan/issues/1226)) ([aad4b26](https://github.com/croffasia/itsaplan/commit/aad4b26bb4070ad797b1d7403d681b103dde370f))
* pulse the delegate avatar's border while its agent works on the issue ([#1223](https://github.com/croffasia/itsaplan/issues/1223)) ([56cf37d](https://github.com/croffasia/itsaplan/commit/56cf37d94d53c24ab1dad4d477b74b98aabf067b))
* show recent agent runs in the AI Team panel and let its groups fold ([#1256](https://github.com/croffasia/itsaplan/issues/1256)) ([b1cc6fc](https://github.com/croffasia/itsaplan/commit/b1cc6fc5166da83c0ddc7d8f618be50e4b99d966))
* **web:** explain what comes to an empty inbox ([#1258](https://github.com/croffasia/itsaplan/issues/1258)) ([4c98312](https://github.com/croffasia/itsaplan/commit/4c9831293cc345e5dbfb1b8e11360b10b38a87bd))
* **web:** invite to add the first agent in the AI Team panel ([#1261](https://github.com/croffasia/itsaplan/issues/1261)) ([55efd03](https://github.com/croffasia/itsaplan/commit/55efd03e8e02da0201998795f0feedf1e49e05f3))
* **web:** preview issue files and Docs pages with arrows; borderless dialogs and panels with deeper shadows ([#1225](https://github.com/croffasia/itsaplan/issues/1225)) ([a263a8f](https://github.com/croffasia/itsaplan/commit/a263a8f5f75acc5a6d79409b1d635f6d7e66b051))
* **web:** preview the requests page on the rail and name the plans in locked previews ([#1254](https://github.com/croffasia/itsaplan/issues/1254)) ([1f838f2](https://github.com/croffasia/itsaplan/commit/1f838f2655375cb450c1ccd53e3fae2baabd223a))
* **web:** show how to connect each MCP client with OAuth ([#1221](https://github.com/croffasia/itsaplan/issues/1221)) ([9f5d9f0](https://github.com/croffasia/itsaplan/commit/9f5d9f0b3e6ff42764e5654d8113b6124eadcea9))


### Bug Fixes

* **editor:** compare long paragraphs without exceeding the browser argument limit ([#1240](https://github.com/croffasia/itsaplan/issues/1240)) ([eba5e86](https://github.com/croffasia/itsaplan/commit/eba5e864f51a81a3bbff693e577fa4b4b161f4c1))
* keep discussion unread counts accurate after deletions and delayed reads ([#1245](https://github.com/croffasia/itsaplan/issues/1245)) ([8cca074](https://github.com/croffasia/itsaplan/commit/8cca074986a989e5ac450ef8b75598e0347e46a6))
* keep inbox notifications and subtask links consistent during issue moves ([#1251](https://github.com/croffasia/itsaplan/issues/1251)) ([d89c05e](https://github.com/croffasia/itsaplan/commit/d89c05e5e872951ac5d0c580ccf0a48ff1d4b941))
* let anyone who can open a project star it ([#1252](https://github.com/croffasia/itsaplan/issues/1252)) ([a025a74](https://github.com/croffasia/itsaplan/commit/a025a74ed056c70681119ca5244116e501397c0e))
* refresh boards after edits made before the first poll ([#1238](https://github.com/croffasia/itsaplan/issues/1238)) ([17bb237](https://github.com/croffasia/itsaplan/commit/17bb2375ecb5e2b67ab913c342d31fc1ac4a8543))
* **runner:** keep final answers and chat sessions across tool calls and retries ([#1244](https://github.com/croffasia/itsaplan/issues/1244)) ([783f914](https://github.com/croffasia/itsaplan/commit/783f9143c96bfd102b8a0fbfcb57cf8c244e0b8f))
* **web:** keep conflicting Docs titles safe across reloads ([#1249](https://github.com/croffasia/itsaplan/issues/1249)) ([a20f92c](https://github.com/croffasia/itsaplan/commit/a20f92c6b56984999c55e3966833f76fd1daba1c))
* **web:** keep drafts typed while sending discussion and issue comments ([#1243](https://github.com/croffasia/itsaplan/issues/1243)) ([45e63b5](https://github.com/croffasia/itsaplan/commit/45e63b5c334da5abad4eb4241cb5237d42f8bb46))
* **web:** preserve issue descriptions and valid embeds during file uploads ([#1248](https://github.com/croffasia/itsaplan/issues/1248)) ([a5f00f7](https://github.com/croffasia/itsaplan/commit/a5f00f7ebc3c2792f1f017fc6851917ac233fac7))
* **web:** preserve stickers when reopening a note board during a save or refresh ([#1250](https://github.com/croffasia/itsaplan/issues/1250)) ([1e601c0](https://github.com/croffasia/itsaplan/commit/1e601c04ec63cc02be76569ae63f3b4b892ee996))
* **web:** preserve widget edits while saving a dashboard ([#1246](https://github.com/croffasia/itsaplan/issues/1246)) ([c914ef1](https://github.com/croffasia/itsaplan/commit/c914ef11d5eb576988333c6aef97349711f94815))
* **web:** start previous change navigation at the last edit in Docs ([#1241](https://github.com/croffasia/itsaplan/issues/1241)) ([01b6909](https://github.com/croffasia/itsaplan/commit/01b69090519d929045282d215d5077eedea7ed0e))
* **worker:** preserve issue metadata and links across import pages and retries ([#1242](https://github.com/croffasia/itsaplan/issues/1242)) ([7931ca6](https://github.com/croffasia/itsaplan/commit/7931ca675c46e92e3b51382b9695cbcadd1cea79))


### CI

* run editor and runner tests on pull requests ([#1247](https://github.com/croffasia/itsaplan/issues/1247)) ([101c3fd](https://github.com/croffasia/itsaplan/commit/101c3fd4c7d3b200887a46ecf066581f8bc2a073))


### Tests

* **agent-tools:** isolate network mocks across test files ([#1237](https://github.com/croffasia/itsaplan/issues/1237)) ([7ce90e3](https://github.com/croffasia/itsaplan/commit/7ce90e38fc37a0c5d6c59c32d77e39db7b2f38b5))
* **net:** accept IPv6 loopback in the named host test ([#1229](https://github.com/croffasia/itsaplan/issues/1229)) ([132cca2](https://github.com/croffasia/itsaplan/commit/132cca22cdfae2faa01d0d07d4acd052b98b876e))
* **web:** cover the queue refresh after stopping an agent run ([#1234](https://github.com/croffasia/itsaplan/issues/1234)) ([a443c66](https://github.com/croffasia/itsaplan/commit/a443c66c1fa56968fcf3568988927f57b7b22c35))
* **web:** isolate the filter bar session and browser lifecycle ([#1236](https://github.com/croffasia/itsaplan/issues/1236)) ([2c03989](https://github.com/croffasia/itsaplan/commit/2c03989fbcf2023e81dfca1df7911c9234167c76))
* **web:** load the filter field hook after setting up JSDOM ([#1235](https://github.com/croffasia/itsaplan/issues/1235)) ([da1284c](https://github.com/croffasia/itsaplan/commit/da1284c311081c8a744e18643768c069784592b2))


### Chores

* **api:** update model prices ([#1255](https://github.com/croffasia/itsaplan/issues/1255)) ([bb11f89](https://github.com/croffasia/itsaplan/commit/bb11f898242a8be46915fa2dd3c39bf8812a9b42))
* let a hosted build turn off the check for a newer release ([#1224](https://github.com/croffasia/itsaplan/issues/1224)) ([b6356ca](https://github.com/croffasia/itsaplan/commit/b6356ca498e421dfc2cbf00694c0a6894f796233))
* **runner:** bump version to 0.12.0 ([#1257](https://github.com/croffasia/itsaplan/issues/1257)) ([175e8de](https://github.com/croffasia/itsaplan/commit/175e8de59dcd96098fb5389661270b61e6843380))

## [2.0.0](https://github.com/croffasia/itsaplan/compare/v1.15.0...v2.0.0) (2026-12-17)


### Features

* add dashboards across projects to Home and group its menu ([#1212](https://github.com/croffasia/itsaplan/issues/1212)) ([e3c823c](https://github.com/croffasia/itsaplan/commit/e3c823c88d297f5b4e31290743b5226f50f11bca))
* add five color themes and make every view easier to read ([#1210](https://github.com/croffasia/itsaplan/issues/1210)) ([e23981a](https://github.com/croffasia/itsaplan/commit/e23981ac2692920c6507a41e2f4a54e5f08c67de))
* agent schedules across a workspace's projects under Home, in a grouped Home menu ([#1172](https://github.com/croffasia/itsaplan/issues/1172)) ([fb997d8](https://github.com/croffasia/itsaplan/commit/fb997d8c2aa4ff2dbeff7c78b89615d91e831572))
* ai agents of every team of the workspace under Home ([#1182](https://github.com/croffasia/itsaplan/issues/1182)) ([c0638e1](https://github.com/croffasia/itsaplan/commit/c0638e1957b9320c3cba8b13f664a3fc87bb9de4))
* ask to join a workspace from the start screen, and join new accounts to a team automatically ([#1202](https://github.com/croffasia/itsaplan/issues/1202)) ([80f999a](https://github.com/croffasia/itsaplan/commit/80f999a92ec0baf23a815cb80e3e8a1e8587137d))
* avatars for teams, workspaces and AI agents ([#1190](https://github.com/croffasia/itsaplan/issues/1190)) ([4a3c7fd](https://github.com/croffasia/itsaplan/commit/4a3c7fdfc2b62e76b34497d7bee2213af61787b5))
* boards over several teams and projects in Home ([#1144](https://github.com/croffasia/itsaplan/issues/1144)) ([d522d60](https://github.com/croffasia/itsaplan/commit/d522d60a7ce656f05b36c5f93a8ec69a419b414a))
* choose a 12- or 24-hour clock in account preferences ([#1168](https://github.com/croffasia/itsaplan/issues/1168)) ([22fa9a9](https://github.com/croffasia/itsaplan/commit/22fa9a96afba91f5f5fb3613bda2e6fd10f138f9))
* dialogs for document actions and workspace files in pages ([#1165](https://github.com/croffasia/itsaplan/issues/1165)) ([d68b0e2](https://github.com/croffasia/itsaplan/commit/d68b0e242d1a6b295e0d719ab8222373c47a74b7))
* docs for teams and the workspace, page covers and Mermaid diagrams ([#1173](https://github.com/croffasia/itsaplan/issues/1173)) ([0434d93](https://github.com/croffasia/itsaplan/commit/0434d93348f049246f7f4a7758de72bf52b39101))
* docs in Home and moving pages between projects ([#1160](https://github.com/croffasia/itsaplan/issues/1160)) ([42e7022](https://github.com/croffasia/itsaplan/commit/42e702234b042fe1037d6acc32c41f09e54cb911))
* email requests to join, send chat and push notifications in the reader's language ([#1208](https://github.com/croffasia/itsaplan/issues/1208)) ([ddf072e](https://github.com/croffasia/itsaplan/commit/ddf072ee4bd360a9cb27d3da6ea5bae53f263d2f))
* favorite issues and list them at the top of the sidebar ([#1153](https://github.com/croffasia/itsaplan/issues/1153)) ([758e0c9](https://github.com/croffasia/itsaplan/commit/758e0c99504d4f40a170f803c63e5adbefe96f74))
* **helm:** read credentials from an existing Secret (existingSecret) ([#1145](https://github.com/croffasia/itsaplan/issues/1145)) ([0451149](https://github.com/croffasia/itsaplan/commit/0451149aa5f47291f8c1a137ab3d5da2c404ce1d))
* home page across workspaces, teams and projects ([#1131](https://github.com/croffasia/itsaplan/issues/1131)) ([022b0ce](https://github.com/croffasia/itsaplan/commit/022b0ce1fa5c2f94652c22169c0060708c7c63a0))
* **i18n:** add German (de) localization ([#588](https://github.com/croffasia/itsaplan/issues/588)) ([1f43b43](https://github.com/croffasia/itsaplan/commit/1f43b43815154db151e6796f9fd2df94c74efb06))
* initiatives led by teams, as a table or a timeline ([#1170](https://github.com/croffasia/itsaplan/issues/1170)) ([1b06c44](https://github.com/croffasia/itsaplan/commit/1b06c449dede88f60b06d7c3649052b3dc0ecc38))
* notes in Home and canvas lists in projects ([#1161](https://github.com/croffasia/itsaplan/issues/1161)) ([cb53768](https://github.com/croffasia/itsaplan/commit/cb53768047986c442a7ef3c7ee50c026931d7845))
* one favorites list with folders, opened from the sidebar rail star ([#1191](https://github.com/croffasia/itsaplan/issues/1191)) ([7a64012](https://github.com/croffasia/itsaplan/commit/7a640122ff1457c5e5a8d343d8e3ae31e507a815))
* place a resource a build adds anywhere in the role matrix ([#1167](https://github.com/croffasia/itsaplan/issues/1167)) ([9f5cd9f](https://github.com/croffasia/itsaplan/commit/9f5cd9f35e454aba4249f2c31438ebb61d21bdc8))
* run custom agent tools inside the api or in a container of their own in Docker Compose, Coolify and Helm ([#1177](https://github.com/croffasia/itsaplan/issues/1177)) ([cb31e89](https://github.com/croffasia/itsaplan/commit/cb31e89c5128b992b4f76d919c857613b0c44f3d))
* **runner:** run presets natively on Windows ([#584](https://github.com/croffasia/itsaplan/issues/584)) ([4cab608](https://github.com/croffasia/itsaplan/commit/4cab608b31110fba27cbbfe9dd5feecb2a79c05a))
* show an import job's log on its card ([#1196](https://github.com/croffasia/itsaplan/issues/1196)) ([1462382](https://github.com/croffasia/itsaplan/commit/1462382e96b49dfdaea2c0a54d77bc8a0f5974dc))
* show thinking steps for external agent runs ([#1124](https://github.com/croffasia/itsaplan/issues/1124)) ([cbffa58](https://github.com/croffasia/itsaplan/commit/cbffa58f92ea32f1b8e75319846ec2da999a0d0c))
* sidebar rail with Home, Projects and AI Team spaces, project panels and favorites ([#1188](https://github.com/croffasia/itsaplan/issues/1188)) ([04b05d5](https://github.com/croffasia/itsaplan/commit/04b05d5dc3a8435fd0447a29cbf5c1d204f9f6ed))
* start a new instance with a Getting started project in the chosen language ([#1215](https://github.com/croffasia/itsaplan/issues/1215)) ([617bdb3](https://github.com/croffasia/itsaplan/commit/617bdb31b0d2477aa3b8c978571a6199c04d5ef8))
* **storage:** use the AWS default credential chain when the S3 keys are empty ([#1174](https://github.com/croffasia/itsaplan/issues/1174)) ([a74f2b5](https://github.com/croffasia/itsaplan/commit/a74f2b55094c8d9b7c43853a97e2d6a75785ef37))
* team cycles across a team's projects, with auto-rollover and capacity ([#1171](https://github.com/croffasia/itsaplan/issues/1171)) ([c7eae5d](https://github.com/croffasia/itsaplan/commit/c7eae5dcc35e4599414aa71120b01345c44b1555))
* **web:** a preview of document templates in the Docs rail ([#1166](https://github.com/croffasia/itsaplan/issues/1166)) ([6feb4c3](https://github.com/croffasia/itsaplan/commit/6feb4c3cd60254efde11c6742714588f8be94077))
* **web:** list only the subtasks in the parent's column under a card or row ([#1159](https://github.com/croffasia/itsaplan/issues/1159)) ([ea99f35](https://github.com/croffasia/itsaplan/commit/ea99f35fba0cdf78a76ef014ee62494582e11b2e))
* workspace slugs in links and a Home per workspace ([#1151](https://github.com/croffasia/itsaplan/issues/1151)) ([14640a3](https://github.com/croffasia/itsaplan/commit/14640a386a89550085b1fcb353b2138f58e93d76))


### Improvements

* **api:** return a webhook's signing secret only on create, rotate and explicit read ([#1181](https://github.com/croffasia/itsaplan/issues/1181)) ([18dc49f](https://github.com/croffasia/itsaplan/commit/18dc49f31b4b10d65ea81cb65f0f79758c45aec4))
* filter and group work items by source ([#1201](https://github.com/croffasia/itsaplan/issues/1201)) ([ff45e97](https://github.com/croffasia/itsaplan/commit/ff45e97c365523cc48936de119cbaeab0f94d42a))
* group initiatives by label ([#1206](https://github.com/croffasia/itsaplan/issues/1206)) ([9096c5a](https://github.com/croffasia/itsaplan/commit/9096c5acf817ec06588c00e250959548ddc2d5aa))
* keep the previous workspace and team URL and redirect it to the current one ([#1199](https://github.com/croffasia/itsaplan/issues/1199)) ([4d32ec3](https://github.com/croffasia/itsaplan/commit/4d32ec332fb0255105bd5cc55468a73be2fd0da4))
* log what the Plane, Linear and Trello imports leave out, and cap a source's answer ([#1197](https://github.com/croffasia/itsaplan/issues/1197)) ([c9b191c](https://github.com/croffasia/itsaplan/commit/c9b191c675443da83bb2c29a7a0e7f05a63d1a2e))
* resizable favorites with Clear all, a star flash on add, and scrolling submenus ([#1198](https://github.com/croffasia/itsaplan/issues/1198)) ([4a8c55d](https://github.com/croffasia/itsaplan/commit/4a8c55df86e5ef1b0b274884c1a4c45626a0dfaf))
* show agent names and avatars in runs, close run details on an outside click ([#1205](https://github.com/croffasia/itsaplan/issues/1205)) ([b559033](https://github.com/croffasia/itsaplan/commit/b5590337e53ba656aff88800f1f49415273e716a))
* **web:** close the onboarding dialog without the fly-to-mark animation ([#1119](https://github.com/croffasia/itsaplan/issues/1119)) ([e538008](https://github.com/croffasia/itsaplan/commit/e538008858dca4413f4ab4849d57ac028e690334))
* **web:** grouped workspace, team and teams menus, workspace settings in the Home sidebar ([#1178](https://github.com/croffasia/itsaplan/issues/1178)) ([dc45568](https://github.com/croffasia/itsaplan/commit/dc4556854af04a92045463da6d0fb3e6ef5bed76))
* **web:** issue side panel navigation, compact header and resizable width ([#1194](https://github.com/croffasia/itsaplan/issues/1194)) ([0c6e849](https://github.com/croffasia/itsaplan/commit/0c6e8490941e917b813c543062e162424288df78))
* **web:** quick row of the main properties under the issue title, and an actions menu on phones ([#1154](https://github.com/croffasia/itsaplan/issues/1154)) ([1f3c353](https://github.com/croffasia/itsaplan/commit/1f3c353485b196905d9bb232492d3341b97bcf31))
* **web:** show parent issue titles as tooltips in the breadcrumb ([#1141](https://github.com/croffasia/itsaplan/issues/1141)) ([a19b60a](https://github.com/croffasia/itsaplan/commit/a19b60a3b0e42f2428fe7b766b7fd129bfb857ff))
* **web:** show team and project in project settings ([#1195](https://github.com/croffasia/itsaplan/issues/1195)) ([56e5bf8](https://github.com/croffasia/itsaplan/commit/56e5bf8a15b0e4f54e50b7d9d8f35d83ae6cfd95))


### Bug Fixes

* **api:** disconnect a Git account or repository when the host does not answer ([#1203](https://github.com/croffasia/itsaplan/issues/1203)) ([b4c9897](https://github.com/croffasia/itsaplan/commit/b4c9897327eaea3512263219349ab187999888fb))
* **api:** keep deletes and agents working on a database with a self-signed certificate ([#1122](https://github.com/croffasia/itsaplan/issues/1122)) ([6b84c95](https://github.com/croffasia/itsaplan/commit/6b84c95c30fad7f370e0961bf25ab370d4d2a91b))
* default OpenAI agents to gpt-6.1-terra and keep built-in model prices in the repository ([#1135](https://github.com/croffasia/itsaplan/issues/1135)) ([6d33b93](https://github.com/croffasia/itsaplan/commit/6d33b9308773c9dd9c250a8e29fb5aaf6f5468ec))
* keep typed text as is in emails and leave out empty paragraphs ([#1209](https://github.com/croffasia/itsaplan/issues/1209)) ([6810ba3](https://github.com/croffasia/itsaplan/commit/6810ba36da2f6173fce992aa21f7d08c265c06f0))
* move started issues forward when a pull request opens ([#1162](https://github.com/croffasia/itsaplan/issues/1162)) ([31e207a](https://github.com/croffasia/itsaplan/commit/31e207a5e8be1ffcb458101f429a478890ced51d))
* **web:** clear match any when restoring a lone filter ([#1148](https://github.com/croffasia/itsaplan/issues/1148)) ([b1d9b10](https://github.com/croffasia/itsaplan/commit/b1d9b10a12db85150f46dfb5f2675ea45201c884))
* **web:** keep the home page within the screen on a phone ([#1211](https://github.com/croffasia/itsaplan/issues/1211)) ([baabf2e](https://github.com/croffasia/itsaplan/commit/baabf2e368fbf8b5f6d003620d6d2694329632f9))
* **web:** let Home and End move the cursor in search inputs ([#1140](https://github.com/croffasia/itsaplan/issues/1140)) ([790d506](https://github.com/croffasia/itsaplan/commit/790d506256efd0f052f73c5d14eb207c2e660503))
* **web:** preserve note board edits made during autosave ([#1150](https://github.com/croffasia/itsaplan/issues/1150)) ([85e4bd6](https://github.com/croffasia/itsaplan/commit/85e4bd648ede76b667a93d5a0f366c2d2f13360d))
* **web:** return to the previous page from account and workspace pages, stop avatar flicker ([#1204](https://github.com/croffasia/itsaplan/issues/1204)) ([2558591](https://github.com/croffasia/itsaplan/commit/2558591942fbd5ca01b96dbc4760ebf533de1d74))
* **web:** skip spellcheck in inline code and code blocks ([#1184](https://github.com/croffasia/itsaplan/issues/1184)) ([db9c269](https://github.com/croffasia/itsaplan/commit/db9c269ef33c8671252bc83400e421bdf96b311c))
* **web:** translate texts left in English ([#1207](https://github.com/croffasia/itsaplan/issues/1207)) ([35ad3de](https://github.com/croffasia/itsaplan/commit/35ad3def583cc411097bc7f81517809353c8aee1))
* **web:** use the account username in the copied branch name ([#1132](https://github.com/croffasia/itsaplan/issues/1132)) ([505b324](https://github.com/croffasia/itsaplan/commit/505b3240fd8e9d11927466e6642bdf740cca10a3))


### Performance

* **api:** leave issue descriptions out of the board payload ([#1126](https://github.com/croffasia/itsaplan/issues/1126)) ([cd6ffb3](https://github.com/croffasia/itsaplan/commit/cd6ffb3482bea82e5c92f008a8dc6e24887c14dd))
* load the release notes only when the release history opens ([#1134](https://github.com/croffasia/itsaplan/issues/1134)) ([f22653f](https://github.com/croffasia/itsaplan/commit/f22653fb2b9c15b0367bd0527e475cb837b3214c))


### Refactoring

* **web:** let a filter bar leave fields out of its add menu ([#1169](https://github.com/croffasia/itsaplan/issues/1169)) ([7198620](https://github.com/croffasia/itsaplan/commit/7198620efef6f98e52dfc96de76bb52631c73095))
* **web:** let a list an edition adds under Home keep its own scope ([#1164](https://github.com/croffasia/itsaplan/issues/1164)) ([6e201c7](https://github.com/croffasia/itsaplan/commit/6e201c78f1a1ad4496fa403318160ed57dd08b91))


### Documentation

* add the Cloud plans to the README ([#1120](https://github.com/croffasia/itsaplan/issues/1120)) ([bd590a7](https://github.com/croffasia/itsaplan/commit/bd590a7a7fea2a69786ca13390804654fbc94afe))
* remove the Docker button from the README ([#1214](https://github.com/croffasia/itsaplan/issues/1214)) ([50825c1](https://github.com/croffasia/itsaplan/commit/50825c1a5c594a551b0c0682ecb28331fbe67681))
* update the plans in the README and add NaaS Labs to the teams ([#1213](https://github.com/croffasia/itsaplan/issues/1213)) ([7809a57](https://github.com/croffasia/itsaplan/commit/7809a57b55054b30e977f493c799c5ef6f31180f))


### Build

* override unzipper to 0.12.4 for GHSA-2756-j7rr-9464 ([#1116](https://github.com/croffasia/itsaplan/issues/1116)) ([c7914b1](https://github.com/croffasia/itsaplan/commit/c7914b1783270afa6b229da47df0a69de72d62b3))


### Tests

* **api:** restore the workspace admin grant as built on read ([#1189](https://github.com/croffasia/itsaplan/issues/1189)) ([79a6630](https://github.com/croffasia/itsaplan/commit/79a6630db48899b13b1f59558e10ca62998138bc))
* **web:** show the cached order before a pinned move is answered ([#1163](https://github.com/croffasia/itsaplan/issues/1163)) ([d101ef0](https://github.com/croffasia/itsaplan/commit/d101ef09257da799693c1886f8bc4b21b0dff2ba))


### Chores

* **api:** update model prices ([#1176](https://github.com/croffasia/itsaplan/issues/1176)) ([acaa965](https://github.com/croffasia/itsaplan/commit/acaa9650e8b304d002acc293c7844e7e93fadd3e))
* **runner:** bump version to 0.11.0 ([b6b30a3](https://github.com/croffasia/itsaplan/commit/b6b30a301128dd5af6eaa753c8679200db8a2244))

## [1.15.0](https://github.com/croffasia/itsaplan/compare/v1.14.0...v1.15.0) (2026-12-07)


### Features

* add an initiative progress report ([#1103](https://github.com/croffasia/itsaplan/issues/1103)) ([0fb1251](https://github.com/croffasia/itsaplan/commit/0fb12517fd69b36559944889475ac56fb5e76c0c))
* add cycle progress and velocity reports with cycle dashboard widgets ([#1096](https://github.com/croffasia/itsaplan/issues/1096)) ([14599d7](https://github.com/croffasia/itsaplan/commit/14599d72e60451ffce9d2e67fa6b09eff84e58c2))
* **api:** bulk issue tools, move_subtasks and compact issue reads in MCP ([#1114](https://github.com/croffasia/itsaplan/issues/1114)) ([03ebc56](https://github.com/croffasia/itsaplan/commit/03ebc56a9ae9e93a274153ebbb5b6ecf2fe26a8d))
* let a build show the instance's own name and logo ([#1115](https://github.com/croffasia/itsaplan/issues/1115)) ([3b90d59](https://github.com/croffasia/itsaplan/commit/3b90d59a4cd76b5b29e8f1333d0f5b20292a9b2d))
* let a build turn off god mode sections and blocks ([#1101](https://github.com/croffasia/itsaplan/issues/1101)) ([03ccb64](https://github.com/croffasia/itsaplan/commit/03ccb64dc756fac34e786a0eef837687116f0ae4))
* let a build turn on workspace SCIM per workspace, lock workspaces and cap the API key limit ([#1097](https://github.com/croffasia/itsaplan/issues/1097)) ([eece3fd](https://github.com/croffasia/itsaplan/commit/eece3fd87785fc9287fd5af79725992292a54e0e))
* **web:** let a build place a work section after any sidebar entry and give it sub-pages ([#1104](https://github.com/croffasia/itsaplan/issues/1104)) ([37f705c](https://github.com/croffasia/itsaplan/commit/37f705c95c3b59283f49eaa0eadc52228790265f))
* **web:** let a build replace the banner over a section preview ([#1098](https://github.com/croffasia/itsaplan/issues/1098)) ([d445e42](https://github.com/croffasia/itsaplan/commit/d445e422894033803f611f76488b74e3efdb4d5b))
* **web:** open a person card from a mention ([#1095](https://github.com/croffasia/itsaplan/issues/1095)) ([5019970](https://github.com/croffasia/itsaplan/commit/5019970d6a2e57028a33435a02364165deb98cb2))


### Improvements

* **api:** return short results from MCP issue writes ([#1111](https://github.com/croffasia/itsaplan/issues/1111)) ([90fbf9a](https://github.com/croffasia/itsaplan/commit/90fbf9a742694742c18c2cb997c89c5c8ad7f5f5))
* **web:** pin the project switcher footer and workspace row, add an empty team state ([#1113](https://github.com/croffasia/itsaplan/issues/1113)) ([ad813dc](https://github.com/croffasia/itsaplan/commit/ad813dc2b52d95da8e06dcfe960bc7dda29f4a78))
* **web:** restyle the time entry form and name issue properties on hover ([#1093](https://github.com/croffasia/itsaplan/issues/1093)) ([ea3b568](https://github.com/croffasia/itsaplan/commit/ea3b56847d1788cf1910da24385a418413204d47))


### Bug Fixes

* link Bitbucket branches from pushes and connect access tokens ([#1109](https://github.com/croffasia/itsaplan/issues/1109)) ([4783799](https://github.com/croffasia/itsaplan/commit/47837992031030268d3330ec3e060c68bf2b77bf))
* record deleted subtasks in history and confirm what deleting a state removes ([#1110](https://github.com/croffasia/itsaplan/issues/1110)) ([5dfbc86](https://github.com/croffasia/itsaplan/commit/5dfbc86ea75818765bfab514e85904020c5f65f4))
* **web:** send the create request from the team skills page ([#1108](https://github.com/croffasia/itsaplan/issues/1108)) ([6d428b6](https://github.com/croffasia/itsaplan/commit/6d428b6f937b5d13f0e73ecf825d7bb091bfa516))


### Performance

* speed up the dashboard widget queries ([#1107](https://github.com/croffasia/itsaplan/issues/1107)) ([4e33212](https://github.com/croffasia/itsaplan/commit/4e3321270aa293c35a7bf8e5a090af96b83bc0be))


### Documentation

* rework the README for the Team and Pro plans and add Phụ Tùng Ô Tô Quang Vũ to the teams ([#1091](https://github.com/croffasia/itsaplan/issues/1091)) ([8481602](https://github.com/croffasia/itsaplan/commit/8481602fda04af796ad68fd13280638a1f9039b5))


### Tests

* **web:** remove two media route tests ([#1112](https://github.com/croffasia/itsaplan/issues/1112)) ([105e99d](https://github.com/croffasia/itsaplan/commit/105e99ddc1817dc1314fe79a54c4189dbd57e4cf))

## [1.14.0](https://github.com/croffasia/itsaplan/compare/v1.13.0...v1.14.0) (2026-12-04)


### Features

* a member custom field that holds several people ([#1062](https://github.com/croffasia/itsaplan/issues/1062)) ([c7ce2d0](https://github.com/croffasia/itsaplan/commit/c7ce2d049cd4d85c3e956fb562ec6ee49fd08e59))
* actions keep extension blocks, with a dialog in rows and action rows on one line ([#1077](https://github.com/croffasia/itsaplan/issues/1077)) ([f604919](https://github.com/croffasia/itsaplan/commit/f604919ccf5c5a52341db563ea8a1bf3da1297db))
* add Email and Microsoft 365 Mail tools for agents to search, read, sort, send and reply, and open attachments with the user's consent ([#1035](https://github.com/croffasia/itsaplan/issues/1035)) ([bd16bc4](https://github.com/croffasia/itsaplan/commit/bd16bc479be2ec46b5acd7a0ea0e0fc345ce0b74))
* add images, videos and files to issue comments by drop, paste or the paperclip ([#1041](https://github.com/croffasia/itsaplan/issues/1041)) ([fcbe92b](https://github.com/croffasia/itsaplan/commit/fcbe92b10da6419a44400101c39a9b69e2812f5a))
* agent runs go on in a conversation a run can continue, and runners resume its session ([#1071](https://github.com/croffasia/itsaplan/issues/1071)) ([85ce17c](https://github.com/croffasia/itsaplan/commit/85ce17c268aefac760681a2ce027cfed178987a4))
* **agent-tools:** add X tools for agents to post, like, repost, read the home timeline and mentions, and search posts ([#1034](https://github.com/croffasia/itsaplan/issues/1034)) ([845d892](https://github.com/croffasia/itsaplan/commit/845d892020078dbd9f33dec39f27aa59a14c9c8d))
* choose the order of pinned Docs pages ([#1012](https://github.com/croffasia/itsaplan/issues/1012)) ([0ca5a12](https://github.com/croffasia/itsaplan/commit/0ca5a1240cecc03a1bbde324da0d71e98bec571f))
* let an extension add sources of activity authors, with their icons ([#1027](https://github.com/croffasia/itsaplan/issues/1027)) ([5418a5e](https://github.com/croffasia/itsaplan/commit/5418a5e438d94b0ccbc6efc01b373f05eec9dc61))
* let an extension add work pages, issue sections, live refresh scopes and runs on no work item ([#1030](https://github.com/croffasia/itsaplan/issues/1030)) ([612ff8a](https://github.com/croffasia/itsaplan/commit/612ff8a9a2be9f1b45b787e8bd5e348df361d875))
* list ScrapeCreators locked, fold an integration's groups and list recommended ones first in the add-tool dialog ([#1043](https://github.com/croffasia/itsaplan/issues/1043)) ([970b8ac](https://github.com/croffasia/itsaplan/commit/970b8ac7fd47bca6981ac0590f851aa148501575))
* lock workspaces past the owned limit and let a build turn personal workspaces and workspace SCIM on ([#1085](https://github.com/croffasia/itsaplan/issues/1085)) ([e1fee2e](https://github.com/croffasia/itsaplan/commit/e1fee2eae6feec8f389aee9f46852c3979a4610e))
* record who created an issue and filter views by it ([#1049](https://github.com/croffasia/itsaplan/issues/1049)) ([a86b7e0](https://github.com/croffasia/itsaplan/commit/a86b7e0bb99d392dc265aaaf61a14a3b26cf959d))
* redesign Accounts and team Git and list the repositories each host token reaches ([#1026](https://github.com/croffasia/itsaplan/issues/1026)) ([3be0afe](https://github.com/croffasia/itsaplan/commit/3be0afe4db94a9333171d46721481a4946c7cb9e))
* require closed checklists before an issue moves to a completed column ([#1044](https://github.com/croffasia/itsaplan/issues/1044)) ([fa5af0f](https://github.com/croffasia/itsaplan/commit/fa5af0f84965772506bb49a44b9f7c486c5a9118))
* send notifications to Discord and add Discord tools for agents ([#1038](https://github.com/croffasia/itsaplan/issues/1038)) ([a46ada2](https://github.com/croffasia/itsaplan/commit/a46ada23bec539f05d7f1ebaddc1d8029fe47c1f))
* show where an issue came from before its number and under its title, and let an extension add sources ([#1031](https://github.com/croffasia/itsaplan/issues/1031)) ([4014c57](https://github.com/croffasia/itsaplan/commit/4014c5751e20f8a5839be0db837c3810a8dbb113))
* store attachments in an external S3 store with S3_EXTERNAL_ENDPOINT ([#1086](https://github.com/croffasia/itsaplan/issues/1086)) ([9bf469d](https://github.com/croffasia/itsaplan/commit/9bf469d27e73fff07e3a77647d870c5a2a54ff5e))
* sync repository issue comments, files and authors both ways ([#1019](https://github.com/croffasia/itsaplan/issues/1019)) ([7e5e846](https://github.com/croffasia/itsaplan/commit/7e5e846ace3c3c71c4d3942e7c9d8a6e394ebfb5))
* views can match any of their filters ([#1056](https://github.com/croffasia/itsaplan/issues/1056)) ([5087742](https://github.com/croffasia/itsaplan/commit/508774289d22f81fcbbe30dfd90ec01b1815c0f9))
* **web:** keep board filters per project and tab ([#1016](https://github.com/croffasia/itsaplan/issues/1016)) ([e0d91ed](https://github.com/croffasia/itsaplan/commit/e0d91ed7ee3575c6941d239e357753eb311338dc))
* **web:** show only the open subtasks under a card or row ([#1079](https://github.com/croffasia/itsaplan/issues/1079)) ([f4ecfd4](https://github.com/croffasia/itsaplan/commit/f4ecfd467e8188b2ea21f82d47224e69dc02e880))


### Improvements

* faster issue search ranked by matched words, with typos, comments and a steady palette ([#1074](https://github.com/croffasia/itsaplan/issues/1074)) ([92a90c0](https://github.com/croffasia/itsaplan/commit/92a90c0f099c5263d420e163567b8e0d84712d77))
* grant role permissions in order ([#1008](https://github.com/croffasia/itsaplan/issues/1008)) ([909b0ac](https://github.com/croffasia/itsaplan/commit/909b0ac25a2c93447556b90225306b3acdde6b5d))
* group webhook events into cards with an example body, and let an extension add events to any group ([#1032](https://github.com/croffasia/itsaplan/issues/1032)) ([74dcec2](https://github.com/croffasia/itsaplan/commit/74dcec20704f232e8b68d270c59afd03558deae6))
* show logged time on board cards and columns ([#1089](https://github.com/croffasia/itsaplan/issues/1089)) ([a85849e](https://github.com/croffasia/itsaplan/commit/a85849e283fc058f0e023bb4dc94e2ce23f62be2))
* **web:** a searchable filter menu with avatars, icons and issue counts ([#1018](https://github.com/croffasia/itsaplan/issues/1018)) ([45ab408](https://github.com/croffasia/itsaplan/commit/45ab4089efaf5bafbd854bd091094f259b6048c4))
* **web:** bulk select and drag in table, timeline and calendar ([#1075](https://github.com/croffasia/itsaplan/issues/1075)) ([3701090](https://github.com/croffasia/itsaplan/commit/3701090fff07c1fc54fe3c6d3c3ffaa5a11f2168))
* **web:** drag the docs pages list wider ([#1053](https://github.com/croffasia/itsaplan/issues/1053)) ([5f49ee0](https://github.com/croffasia/itsaplan/commit/5f49ee0e724794d4f91f25dc050badeddc43b2a3))
* **web:** give agent answers readable typography ([#1013](https://github.com/croffasia/itsaplan/issues/1013)) ([e811283](https://github.com/croffasia/itsaplan/commit/e8112831b365c5be6e9462d331e62eeaa6f40056))
* **web:** show an agent's tools as chips by account, confirm turning one off, and add the rest of a group from its last chip ([#1040](https://github.com/croffasia/itsaplan/issues/1040)) ([6f8bf82](https://github.com/croffasia/itsaplan/commit/6f8bf82add3adbf2556036a7faf217c61c28e3d1))
* **web:** show only filled issue properties and add the rest from a menu ([#1029](https://github.com/croffasia/itsaplan/issues/1029)) ([5e68bc6](https://github.com/croffasia/itsaplan/commit/5e68bc6e5dfac2cab00f729099450b66eaaaec92))
* **web:** show only filled issue sections and add from one row ([#1021](https://github.com/croffasia/itsaplan/issues/1021)) ([8e90692](https://github.com/croffasia/itsaplan/commit/8e906928fb6a3faf3657ecdce78ab21cc323f3a2))
* **web:** show Stop in place of Send in the agent chat and stop a reply with Esc ([#1042](https://github.com/croffasia/itsaplan/issues/1042)) ([d7c4957](https://github.com/croffasia/itsaplan/commit/d7c49572aa7cd6f332b82a4855ae598e9434aafb))
* **web:** show the assignee on subtask and link rows ([#1067](https://github.com/croffasia/itsaplan/issues/1067)) ([12a3961](https://github.com/croffasia/itsaplan/commit/12a39615688ee1d1fe41c26bb1d4579524b3a0b8))
* **web:** show the Requests page in the Pro preview of request settings ([#1057](https://github.com/croffasia/itsaplan/issues/1057)) ([baf0b3c](https://github.com/croffasia/itsaplan/commit/baf0b3ce12bbe8afbc2bda83d26b6f270aaec782))


### Bug Fixes

* **api:** give every MCP tool parameter a schema type for Vertex AI and Gemini ([#1084](https://github.com/croffasia/itsaplan/issues/1084)) ([d9205b2](https://github.com/croffasia/itsaplan/commit/d9205b2f81adde732da79fa208eca75b5eabc771))
* **api:** match each word of an issue search and rank title hits first ([#1065](https://github.com/croffasia/itsaplan/issues/1065)) ([c2b24e8](https://github.com/croffasia/itsaplan/commit/c2b24e8e7cc112e28ea6f26bc0b4d8352a6e79b0))
* **api:** shorter MCP instructions that leave commits and pull requests to the repository's rules ([#1076](https://github.com/croffasia/itsaplan/issues/1076)) ([706aa21](https://github.com/croffasia/itsaplan/commit/706aa2101870e61563b7e6fb336678643cde4d57))
* **api:** store runner payloads that carry a NUL character ([#1025](https://github.com/croffasia/itsaplan/issues/1025)) ([761a72e](https://github.com/croffasia/itsaplan/commit/761a72ec22752134a193d13ef60f01d07415db4f))
* **auth:** keep MCP refresh working after the consenting session expired ([#1023](https://github.com/croffasia/itsaplan/issues/1023)) ([135bc5f](https://github.com/croffasia/itsaplan/commit/135bc5f52bff00567e999fe25420199f136fc4e4))
* keep a runner's whole answer, the end of an error and both ends of a tool call ([#1055](https://github.com/croffasia/itsaplan/issues/1055)) ([3679054](https://github.com/croffasia/itsaplan/commit/36790548ad13822a566c228766a0b5c7fe3b6d80))
* keep saving a document while the user types, retry a failed save, and save it with fewer queries ([#1037](https://github.com/croffasia/itsaplan/issues/1037)) ([7914b60](https://github.com/croffasia/itsaplan/commit/7914b60711da4b7a4310cf22d0915b0f99c15f3f))
* update cross-spawn to 7.1.2 for GHSA-ghv9-86vm-4v8m ([#1069](https://github.com/croffasia/itsaplan/issues/1069)) ([629da19](https://github.com/croffasia/itsaplan/commit/629da1969103d6a2302792fd8e14605cecbb6b8b))
* update dompurify to 3.5.1 for GHSA-hrxw-jjj6-2g2j ([#1080](https://github.com/croffasia/itsaplan/issues/1080)) ([fafbb28](https://github.com/croffasia/itsaplan/commit/fafbb2835e8fedf2032722e63cf865fea9cf067d))
* update ws to 8.23.1 for GHSA-37g9-w4hg-h9qr ([#1070](https://github.com/croffasia/itsaplan/issues/1070)) ([ac92485](https://github.com/croffasia/itsaplan/commit/ac92485b7a48072c8d178c6c7778ab1698084248))
* **web:** autosave collaborative edits during continuous typing ([#1060](https://github.com/croffasia/itsaplan/issues/1060)) ([bd86f49](https://github.com/croffasia/itsaplan/commit/bd86f49b72257df3b12c145266417ea3852d84d5))
* **web:** hide turned-off project sections on cycle, initiative and shared boards ([#1087](https://github.com/croffasia/itsaplan/issues/1087)) ([ebfe025](https://github.com/croffasia/itsaplan/commit/ebfe0255b803aa8b45232cd1366e575bea674150))
* **web:** ignore deleted custom fields in saved board views ([#1058](https://github.com/croffasia/itsaplan/issues/1058)) ([8d52f99](https://github.com/croffasia/itsaplan/commit/8d52f99e6a6bfdbf163890da59bb182c20ca7970))
* **web:** keep attachment insertion aligned while upload is pending ([#1061](https://github.com/croffasia/itsaplan/issues/1061)) ([2ce2928](https://github.com/croffasia/itsaplan/commit/2ce2928c8edf7da40951ba611cd24e62049194b1))
* **web:** keep document draft recovery while a save is pending ([#1059](https://github.com/croffasia/itsaplan/issues/1059)) ([3b1ddf5](https://github.com/croffasia/itsaplan/commit/3b1ddf51d95ef732176f1767cd1d3d7f1fb554d5))
* **web:** let the Docs home scroll on small screens ([#1010](https://github.com/croffasia/itsaplan/issues/1010)) ([5d8d1a4](https://github.com/croffasia/itsaplan/commit/5d8d1a4b97bc4fba7f19642c56792e6b8617c24d))
* **worker:** keep code blocks whole in a Plane import ([#1047](https://github.com/croffasia/itsaplan/issues/1047)) ([e9f1946](https://github.com/croffasia/itsaplan/commit/e9f1946cd876ecdb79c33d8665c561b3d46679f7))


### Documentation

* add a Trusted by row and a list of teams ([#1005](https://github.com/croffasia/itsaplan/issues/1005)) ([93f5bb0](https://github.com/croffasia/itsaplan/commit/93f5bb05b24480c269e139e2f6cd4db6048287e8))
* add four teams to the Trusted by row and the list of teams ([#1068](https://github.com/croffasia/itsaplan/issues/1068)) ([b44ed60](https://github.com/croffasia/itsaplan/commit/b44ed607e3142af31f9a6537b631390206717313))


### Chores

* **runner:** bump version to 0.10.0 ([#1088](https://github.com/croffasia/itsaplan/issues/1088)) ([7f48c34](https://github.com/croffasia/itsaplan/commit/7f48c345ed584c3140b34a773c726bd21f80cc46))

## [1.13.0](https://github.com/croffasia/itsaplan/compare/v1.12.0...v1.13.0) (2026-11-24)


### Features

* add a Docs home with pinned pages, top-level cards, favorites and recent updates ([#968](https://github.com/croffasia/itsaplan/issues/968)) ([79e88c4](https://github.com/croffasia/itsaplan/commit/79e88c48dff8d3ccd1130880ad3404c45fcb7cd9))
* add Italian (it) interface language ([#981](https://github.com/croffasia/itsaplan/issues/981)) ([5627134](https://github.com/croffasia/itsaplan/commit/56271340a1d47a5a1a129a92ec527a69bfce1997))
* **agent-tools:** add Baserow table and row tools for AI agents ([#961](https://github.com/croffasia/itsaplan/issues/961)) ([9ab0b52](https://github.com/croffasia/itsaplan/commit/9ab0b522e3a21afbd665e52022d6bdabec2b39f6))
* **agent-tools:** add GitLab tools for issues and merge requests ([#975](https://github.com/croffasia/itsaplan/issues/975)) ([f801784](https://github.com/croffasia/itsaplan/commit/f8017847c52d590f77e77ed3579b6eccbf4ceae2))
* **agent-tools:** add pull request review and merge tools to GitHub and Gitea ([#977](https://github.com/croffasia/itsaplan/issues/977)) ([33d50b1](https://github.com/croffasia/itsaplan/commit/33d50b1ff5f4b976ccb75c291b83d56835cb39f0))
* agents panel with chat and runs, team owners and managers reach every project ([#993](https://github.com/croffasia/itsaplan/issues/993)) ([acf4042](https://github.com/croffasia/itsaplan/commit/acf404232a22f9b6c3d1521f223173ae5a9257f4))
* allow marking initiatives as favorites in the left panel ([#927](https://github.com/croffasia/itsaplan/issues/927)) ([#965](https://github.com/croffasia/itsaplan/issues/965)) ([f670a46](https://github.com/croffasia/itsaplan/commit/f670a46e77769e1141a1f3fad397440e8abd9316))
* **api:** keep the filed title and description on the created entry ([#979](https://github.com/croffasia/itsaplan/issues/979)) ([24f91b6](https://github.com/croffasia/itsaplan/commit/24f91b663918a8c2a8684178d8e5cb6a366364ab))
* **api:** let agents list the repositories connected to a project ([#976](https://github.com/croffasia/itsaplan/issues/976)) ([6aa43c2](https://github.com/croffasia/itsaplan/commit/6aa43c21d7b11f6abc7189dc8973b5b21ab78e40))
* ask the instance owner once to list the company on itsaplan.dev ([#986](https://github.com/croffasia/itsaplan/issues/986)) ([ddc14f4](https://github.com/croffasia/itsaplan/commit/ddc14f4f78a9deb53dbad2b2e5015be0fc977243))
* leave deactivated accounts out of assignee pickers ([#958](https://github.com/croffasia/itsaplan/issues/958)) ([#964](https://github.com/croffasia/itsaplan/issues/964)) ([fd48c8b](https://github.com/croffasia/itsaplan/commit/fd48c8b6615a6c141eb03cb670b1abb61e0c1130))
* let an extension add actions and groups to an internal agent's catalog ([#982](https://github.com/croffasia/itsaplan/issues/982)) ([ebbaa77](https://github.com/croffasia/itsaplan/commit/ebbaa77b1acde58be47236c64104b7f6a90194cc))
* list integrations of other editions in the tool catalog, locked ([#980](https://github.com/croffasia/itsaplan/issues/980)) ([cc39627](https://github.com/croffasia/itsaplan/commit/cc39627612ae20df9050188491be0a823e8fde21))
* manage notifications of all projects in one place, with defaults ([#997](https://github.com/croffasia/itsaplan/issues/997)) ([946efa1](https://github.com/croffasia/itsaplan/commit/946efa1052faba6d65223742b68054783f74ccd1))
* record who stopped an agent run and show it on the run page ([#971](https://github.com/croffasia/itsaplan/issues/971)) ([3c0875e](https://github.com/croffasia/itsaplan/commit/3c0875ea1130ef0b269e6568b36fdd356833d714))
* redesign Docs with a page rail, For you, and one access popover ([#991](https://github.com/croffasia/itsaplan/issues/991)) ([fa05211](https://github.com/croffasia/itsaplan/commit/fa05211f0e15844cbadc2c19ad0b11e7e7f10db0))
* search initiatives from the command palette ([#989](https://github.com/croffasia/itsaplan/issues/989)) ([594979b](https://github.com/croffasia/itsaplan/commit/594979b8e430337ad46a0369946c199dc0fc5975))
* send notifications to Slack and add Slack tools for agents ([#973](https://github.com/croffasia/itsaplan/issues/973)) ([edffdaa](https://github.com/croffasia/itsaplan/commit/edffdaae0fefc63773eae396fb4b09d06d94f1e4))
* share a private Docs page with chosen members ([#962](https://github.com/croffasia/itsaplan/issues/962)) ([dc71b78](https://github.com/croffasia/itsaplan/commit/dc71b78726dd3349884100ac692c3f115a7593d7))
* stop agent runs from the run page, the API and MCP ([#967](https://github.com/croffasia/itsaplan/issues/967)) ([8b1ea5b](https://github.com/croffasia/itsaplan/commit/8b1ea5bbc1004a80e0c5764ce3f42036285e13ca))
* sync repository issues to the board ([#990](https://github.com/croffasia/itsaplan/issues/990)) ([50e69a2](https://github.com/croffasia/itsaplan/commit/50e69a2e3fb841720fe7d050df630b1eef9772e1))


### Improvements

* **api:** record the initiator of every agent run ([#959](https://github.com/croffasia/itsaplan/issues/959)) ([a84ffab](https://github.com/croffasia/itsaplan/commit/a84ffab0fd3cd81811009dd411ad16ce343a0527))
* **api:** sort issue lists by board position, dates or priority ([#956](https://github.com/croffasia/itsaplan/issues/956)) ([66ace97](https://github.com/croffasia/itsaplan/commit/66ace974ad8747670a0865c06c3b959e496ef46e))
* link agent runs into chains and gate their steps ([#960](https://github.com/croffasia/itsaplan/issues/960)) ([1b1824e](https://github.com/croffasia/itsaplan/commit/1b1824ed59a15586075ab8d4b66702ee2987ca16))
* **web:** link to the template gallery and fit chat list actions ([#994](https://github.com/croffasia/itsaplan/issues/994)) ([36cb179](https://github.com/croffasia/itsaplan/commit/36cb17940438f29515516e21e2fdda2d7cc8fb0c))
* **web:** list languages by their own names, without flags ([#984](https://github.com/croffasia/itsaplan/issues/984)) ([8ab7b9d](https://github.com/croffasia/itsaplan/commit/8ab7b9d8c3e58a3f2dee67e2d794e052a8e445b6))
* **web:** move a Docs page from a menu, without dragging ([#970](https://github.com/croffasia/itsaplan/issues/970)) ([d913129](https://github.com/croffasia/itsaplan/commit/d913129c20291db7774f4dc52b7abf91de030caf))
* **web:** start the Docs tree collapsed and add expand and collapse all ([#1003](https://github.com/croffasia/itsaplan/issues/1003)) ([10d19af](https://github.com/croffasia/itsaplan/commit/10d19af4dd965d189d267397c9efb0c9bb282859))


### Bug Fixes

* **api:** process Gitea PR pushes and redeliveries of failed git webhooks ([#988](https://github.com/croffasia/itsaplan/issues/988)) ([7401ebe](https://github.com/croffasia/itsaplan/commit/7401ebe07f8634942cab6356d4788a2c4ecf278c))
* **web:** follow the color theme on the notes canvas ([#1000](https://github.com/croffasia/itsaplan/issues/1000)) ([5f89b87](https://github.com/croffasia/itsaplan/commit/5f89b87ced9dfb6c7c4f5d075941bac569d712ac))
* **web:** make item highlights visible in every color theme ([#1001](https://github.com/croffasia/itsaplan/issues/1001)) ([57f06d1](https://github.com/croffasia/itsaplan/commit/57f06d1494fcb683799a7b7e27649cb26d1e34b7))
* **web:** open a link in read-only text once on Cmd or Ctrl click ([#999](https://github.com/croffasia/itsaplan/issues/999)) ([39b5da6](https://github.com/croffasia/itsaplan/commit/39b5da6e62ac40b904070e6e345b894b29d4dff8))
* **web:** open an extended issue share link without a sign-in ([#983](https://github.com/croffasia/itsaplan/issues/983)) ([7076437](https://github.com/croffasia/itsaplan/commit/7076437198cc43befee515af1b74e74e246f51e0))
* **worker:** strip line breaks from the rejected attachment log line ([#987](https://github.com/croffasia/itsaplan/issues/987)) ([304b2d2](https://github.com/croffasia/itsaplan/commit/304b2d2867af787fbf046d545a6aae0d401c2af8))


### CI

* publish floating major and minor docker image tags ([#907](https://github.com/croffasia/itsaplan/issues/907)) ([#966](https://github.com/croffasia/itsaplan/issues/966)) ([beefc93](https://github.com/croffasia/itsaplan/commit/beefc93ef723eebbc8c957be6928dbb926171edf))


### Chores

* **runner:** bump version to 0.9.0 ([#1004](https://github.com/croffasia/itsaplan/issues/1004)) ([f55e373](https://github.com/croffasia/itsaplan/commit/f55e373d40223ae865b1a70ecfd48b4a2668bfda))
* **web:** allow next dev on extra hosts from DEV_ALLOWED_ORIGINS ([#974](https://github.com/croffasia/itsaplan/issues/974)) ([cd2e162](https://github.com/croffasia/itsaplan/commit/cd2e16214e1d427b02924a685e633a19b38426d9))

## [1.12.0](https://github.com/croffasia/itsaplan/compare/v1.11.0...v1.12.0) (2026-11-19)


### Features

* add color palettes and a custom color theme ([#922](https://github.com/croffasia/itsaplan/issues/922)) ([755b7ef](https://github.com/croffasia/itsaplan/commit/755b7ef13952b3e6fea03318c42243bb3e7a13fd))
* add emoji reactions to issue comments ([#918](https://github.com/croffasia/itsaplan/issues/918)) ([ac39e21](https://github.com/croffasia/itsaplan/commit/ac39e218395f8567bbdcfd5e9a6f5a6bc0f83233))
* add Kie image, video, music and speech tools for agents and describe each integration ([#919](https://github.com/croffasia/itsaplan/issues/919)) ([7c06a4a](https://github.com/croffasia/itsaplan/commit/7c06a4a85f522f44c94fc9371776c5a1d40e6319))
* **agent-tools:** add DataForSEO search, keyword, backlink and page audit tools for AI agents ([#915](https://github.com/croffasia/itsaplan/issues/915)) ([21c9b90](https://github.com/croffasia/itsaplan/commit/21c9b9038a51d1b625ac4ad3e59b599d57eb9653))
* **api:** add an opt-in catalog mode to the MCP endpoint ([#943](https://github.com/croffasia/itsaplan/issues/943)) ([f736a96](https://github.com/croffasia/itsaplan/commit/f736a967f971fd24b32ffaddbd08bdb9f6c9b326))
* link and create Gitea and Forgejo pull requests from an issue ([#912](https://github.com/croffasia/itsaplan/issues/912)) ([6de9278](https://github.com/croffasia/itsaplan/commit/6de927834fded1984d5617e0b61e2dcdc2f568e6))
* run agents in the background from the API and MCP and read the result with get_agent_run ([#936](https://github.com/croffasia/itsaplan/issues/936)) ([e7f8eb5](https://github.com/croffasia/itsaplan/commit/e7f8eb5f724808dba1e13fb90df825fad4676979))


### Improvements

* **api:** discover understands everyday words and never returns an empty hand ([#946](https://github.com/croffasia/itsaplan/issues/946)) ([f5b1d74](https://github.com/croffasia/itsaplan/commit/f5b1d7486cb1d42207d961f17f738c90e6853d8f))
* **api:** shorten MCP tool and parameter descriptions and drop the false numeric default ([#950](https://github.com/croffasia/itsaplan/issues/950)) ([987b58a](https://github.com/croffasia/itsaplan/commit/987b58a73dc74f794dfc6a4252beda03e0296454))
* **api:** update Mastra packages to price the newest models ([#955](https://github.com/croffasia/itsaplan/issues/955)) ([a89b98d](https://github.com/croffasia/itsaplan/commit/a89b98dea091a3bca0499268368ba41f1e4a790b))
* make the agent answer length limit a god mode setting ([#937](https://github.com/croffasia/itsaplan/issues/937)) ([34a8ea0](https://github.com/croffasia/itsaplan/commit/34a8ea0b831dff3e12a739be382ca89241c3428a))
* redesign agent runs with filters, grouped history, step timings and attempts ([#917](https://github.com/croffasia/itsaplan/issues/917)) ([0a03885](https://github.com/croffasia/itsaplan/commit/0a03885a4ecfcb8a39ac52fa9d9efa6d459ff925))
* redesign the MCP OAuth consent screen ([#951](https://github.com/croffasia/itsaplan/issues/951)) ([4d97384](https://github.com/croffasia/itsaplan/commit/4d973846b66f09a48e8056224bba3acbe8b16bc9))
* **web:** add a locked Asana import tab and tag Pro links with the place in the app ([#939](https://github.com/croffasia/itsaplan/issues/939)) ([ef8c0fc](https://github.com/croffasia/itsaplan/commit/ef8c0fc3feb1f1cbc3dc77ff4b502c986749819a))
* **web:** drag widgets onto the dashboard from a side panel ([#923](https://github.com/croffasia/itsaplan/issues/923)) ([a83a26b](https://github.com/croffasia/itsaplan/commit/a83a26b8f5e1bb665487e8c485121b033e2264fa))
* **web:** drop the borders in agent runs and center a header without a subtitle ([#938](https://github.com/croffasia/itsaplan/issues/938)) ([b217cc8](https://github.com/croffasia/itsaplan/commit/b217cc8d6ab5fc404216f4304ae3ff8b6cfa1f0f))
* **web:** polish the board, table and calendar views and mirror the timelines in right-to-left languages ([#931](https://github.com/croffasia/itsaplan/issues/931)) ([34fa4b3](https://github.com/croffasia/itsaplan/commit/34fa4b3892bb9695a0daf668737e64d9e9e86ff8))
* **web:** show a preview of the HTTP tool form in the Pro upsell popover ([#953](https://github.com/croffasia/itsaplan/issues/953)) ([255aae8](https://github.com/croffasia/itsaplan/commit/255aae8925ccb8a4d295ee2b14fd0ecb5891067c))
* **web:** show the startup screens one at a time and animate the tour closing ([#949](https://github.com/croffasia/itsaplan/issues/949)) ([5395ec1](https://github.com/croffasia/itsaplan/commit/5395ec1061b84fd211ce39d63e5ff9787ba6a434))


### Bug Fixes

* **api:** check a service credential with its own verify ([#903](https://github.com/croffasia/itsaplan/issues/903)) ([54bd44c](https://github.com/croffasia/itsaplan/commit/54bd44c3258123477e4aafbc200d310a49a16938))
* **api:** keep agent run, chat and MCP streams open through quiet periods ([#934](https://github.com/croffasia/itsaplan/issues/934)) ([e69c133](https://github.com/croffasia/itsaplan/commit/e69c13374bb6e798230c42ff20ca7c62d7ce67cd))
* make the API key and sign-in rate limits god mode settings and answer 429 with Retry-After ([#924](https://github.com/croffasia/itsaplan/issues/924)) ([ed8396e](https://github.com/croffasia/itsaplan/commit/ed8396edd00a61c135618f715a51a191e0faea8e))
* open a Markdown page without a new version and share the page model in @repo/editor ([#909](https://github.com/croffasia/itsaplan/issues/909)) ([7fec8f7](https://github.com/croffasia/itsaplan/commit/7fec8f701027abc70e2580659493d3019c5536d6))
* **runner:** send chat events in batches of at most 200 ([#935](https://github.com/croffasia/itsaplan/issues/935)) ([c205b68](https://github.com/croffasia/itsaplan/commit/c205b687e91f9a96ee7315cb8a4672ce043c71d5))
* update Next.js to 16.4.6 and patch vulnerable dependencies ([#940](https://github.com/croffasia/itsaplan/issues/940)) ([e5a81a1](https://github.com/croffasia/itsaplan/commit/e5a81a1a179c42306a2e35597baf73cae67f9249))
* **web:** keep the issue sidebar below notice strips ([#944](https://github.com/croffasia/itsaplan/issues/944)) ([9536c9e](https://github.com/croffasia/itsaplan/commit/9536c9ee16c5d294bc0e8f4b9fa9b3548985e5a7))
* **web:** keep unsent comments as drafts and show the new text of an edited comment ([#911](https://github.com/croffasia/itsaplan/issues/911)) ([66e4add](https://github.com/croffasia/itsaplan/commit/66e4add27d6952e690fc14b549d6d1b8cb571e69))
* **web:** label the new team name field and say when it is missing ([#913](https://github.com/croffasia/itsaplan/issues/913)) ([eb55223](https://github.com/croffasia/itsaplan/commit/eb55223812b74e7f441f0ed039986f3961f65634))
* **web:** show Jalali days on the Persian timeline and calendar ([#914](https://github.com/croffasia/itsaplan/issues/914)) ([76cd9d6](https://github.com/croffasia/itsaplan/commit/76cd9d66749c93936074bf0bf365566497a565c1))
* **web:** use dynamic viewport height for the fullscreen mobile modal ([#933](https://github.com/croffasia/itsaplan/issues/933)) ([1e78cb7](https://github.com/croffasia/itsaplan/commit/1e78cb7d1c47470897fed48e9a6849fba5d51d24))


### CI

* run the PR title check on pull_request and allow pull_request_target for the CLA only ([#920](https://github.com/croffasia/itsaplan/issues/920)) ([9f05bde](https://github.com/croffasia/itsaplan/commit/9f05bde49c38ba4f7bb3a2712868260f421a0861))


### Chores

* **runner:** bump version to 0.8.2 ([#954](https://github.com/croffasia/itsaplan/issues/954)) ([9128494](https://github.com/croffasia/itsaplan/commit/9128494cd9289b45cbf2b42de65283452b4b770c))

## [1.11.0](https://github.com/croffasia/itsaplan/compare/v1.10.0...v1.11.0) (2026-11-14)


### Features

* add a product tour shown once to every account ([#870](https://github.com/croffasia/itsaplan/issues/870)) ([294ed91](https://github.com/croffasia/itsaplan/commit/294ed91093f7d89679a6e3bfab5b0b389af9ee65))
* **api:** expose inbox notifications as MCP tools ([#856](https://github.com/croffasia/itsaplan/issues/856)) ([1f017cf](https://github.com/croffasia/itsaplan/commit/1f017cf7789a550135d05702a1734671e8f41b34))
* check credentials with their service and redesign the integration dialogs ([#885](https://github.com/croffasia/itsaplan/issues/885)) ([062ffc5](https://github.com/croffasia/itsaplan/commit/062ffc5510d899591efad335b28de606544d06e0))
* choose who can read the API docs ([#880](https://github.com/croffasia/itsaplan/issues/880)) ([b47729d](https://github.com/croffasia/itsaplan/commit/b47729d3f877c2dfdb1e4e42be2e3ad3f9f4ded7))
* configure background jobs in god mode ([#875](https://github.com/croffasia/itsaplan/issues/875)) ([0c8c056](https://github.com/croffasia/itsaplan/commit/0c8c05649a98038e6cc3619336345e6e1e7406b3))
* control public links per instance, workspace and team ([#818](https://github.com/croffasia/itsaplan/issues/818)) ([782491c](https://github.com/croffasia/itsaplan/commit/782491c2bf69a943bd8cc90cf266e91bff4a30e6))
* deliver notifications by Web Push next to email and Telegram ([#890](https://github.com/croffasia/itsaplan/issues/890)) ([f5cc0d7](https://github.com/croffasia/itsaplan/commit/f5cc0d72b22f327e8f293c294cd01af91c7f924e))
* edit email templates and send emails in the reader's language ([#823](https://github.com/croffasia/itsaplan/issues/823)) ([96c9656](https://github.com/croffasia/itsaplan/commit/96c965682c8ac06b05c6f0841da6fd4376d7e251))
* give external agents their tools over MCP, filter tools by group ([#889](https://github.com/croffasia/itsaplan/issues/889)) ([d11482a](https://github.com/croffasia/itsaplan/commit/d11482a1f94ac5aea6754e2de7571392bfa69ab0))
* let the api list webhook events and an extension add its own ([#888](https://github.com/croffasia/itsaplan/issues/888)) ([ceb0eb1](https://github.com/croffasia/itsaplan/commit/ceb0eb16d46e67d7c13da123cd409c9b56b40376))
* nest subtasks up to 8 levels deep ([#866](https://github.com/croffasia/itsaplan/issues/866)) ([121afbc](https://github.com/croffasia/itsaplan/commit/121afbce895b2542049dd68c2f7aee5d1925ed60))
* persian calender ([#862](https://github.com/croffasia/itsaplan/issues/862)) ([ee7653a](https://github.com/croffasia/itsaplan/commit/ee7653ad1c2ae9866d89caa027f56723f0b1d05a))
* share documents with links that expire ([#803](https://github.com/croffasia/itsaplan/issues/803)) ([61a5dcb](https://github.com/croffasia/itsaplan/commit/61a5dcb353d1f47ef13941d5c65b24d314a04a1b))
* **web:** add by-day and by-week modes and quick add to the calendar ([#867](https://github.com/croffasia/itsaplan/issues/867)) ([0aa7fca](https://github.com/croffasia/itsaplan/commit/0aa7fcab03af7ab8d729ed6e3d91fbd664a1e37d))
* **web:** add quick add rows to the table and timeline ([#868](https://github.com/croffasia/itsaplan/issues/868)) ([82ccdc9](https://github.com/croffasia/itsaplan/commit/82ccdc9988957a5031eac9d676e3d837c54d99eb))
* **web:** preview PDF, Office, CSV, markdown and text attachments ([#864](https://github.com/croffasia/itsaplan/issues/864)) ([170010f](https://github.com/croffasia/itsaplan/commit/170010fd30adffeb8bd85f62397d3ba09e807f7c))
* **web:** show desktop notifications for new inbox items ([#884](https://github.com/croffasia/itsaplan/issues/884)) ([1d85c9c](https://github.com/croffasia/itsaplan/commit/1d85c9c3fe52d87b72c6b2af43ffb1e1e3ceccb5))


### Improvements

* rework the add-tool dialog into a grouped multi-integration picker ([#839](https://github.com/croffasia/itsaplan/issues/839)) ([af10353](https://github.com/croffasia/itsaplan/commit/af10353f282a740a87bac6b00f88f0c91e3da4b7))
* search and filter on team tools, skills, integrations and agents ([#898](https://github.com/croffasia/itsaplan/issues/898)) ([2aabd6b](https://github.com/croffasia/itsaplan/commit/2aabd6bfb47f601bce364f342e1a86096c95961b))
* search the tools list and show what each tool does ([#846](https://github.com/croffasia/itsaplan/issues/846)) ([b3f1580](https://github.com/croffasia/itsaplan/commit/b3f1580c68e0d7048697af9479ef680584f5d0f9))
* show the source project on import jobs and import more entity types ([#859](https://github.com/croffasia/itsaplan/issues/859)) ([e58bb8e](https://github.com/croffasia/itsaplan/commit/e58bb8e8b8d8668d1ef830f5771142e31de18a73))
* start a new account with its own team and no what's new screen ([#869](https://github.com/croffasia/itsaplan/issues/869)) ([41d25c1](https://github.com/croffasia/itsaplan/commit/41d25c170368c8bc710e11999cc41d3207fe3b5c))
* usage filter by period and several projects ([#900](https://github.com/croffasia/itsaplan/issues/900)) ([be6450b](https://github.com/croffasia/itsaplan/commit/be6450be3e81043a3fdf1ef01a49b02a9564c913))
* **web:** move the JSON export to the Import/Export header and add an Upgrade to Pro button ([#861](https://github.com/croffasia/itsaplan/issues/861)) ([34b319c](https://github.com/croffasia/itsaplan/commit/34b319c7a4009e2392bffabe2eff223ff5ac483f))
* **web:** offer desktop notifications once in the app shell ([#895](https://github.com/croffasia/itsaplan/issues/895)) ([792ebbf](https://github.com/croffasia/itsaplan/commit/792ebbfc6774442f4bd68fcc67527d0dd64ba8f0))
* **web:** pick skills, tools and projects in the agent editor ([#899](https://github.com/croffasia/itsaplan/issues/899)) ([1ded4a2](https://github.com/croffasia/itsaplan/commit/1ded4a24dfdc0b7701f107538fa44332dadc4b98))
* **web:** project settings show a preview of agent workflows ([#901](https://github.com/croffasia/itsaplan/issues/901)) ([94c4c55](https://github.com/croffasia/itsaplan/commit/94c4c55b7a59ae34007a374beefa2ebb3bacd9e2))
* **web:** rewrite the General page texts in god mode ([#853](https://github.com/croffasia/itsaplan/issues/853)) ([03b908c](https://github.com/croffasia/itsaplan/commit/03b908ca235a6510ab910cf91bc4544aa01a236d))
* **web:** show a schedule in UTC or in your own time ([#820](https://github.com/croffasia/itsaplan/issues/820)) ([904812c](https://github.com/croffasia/itsaplan/commit/904812cdea4c1edb28d7d8d275c9f4b892112220))
* **web:** show an import as numbered steps ([#871](https://github.com/croffasia/itsaplan/issues/871)) ([77cff73](https://github.com/croffasia/itsaplan/commit/77cff739155e4fa064d90e014a8b0d5731df85cc))
* **web:** show an Upgrade to Pro button in the sidebar to the instance owner ([#865](https://github.com/croffasia/itsaplan/issues/865)) ([b0ce5f8](https://github.com/croffasia/itsaplan/commit/b0ce5f8f38e43ec04deaba03e9924281bd38b424))
* **web:** show the calendar flush with the view edges ([#878](https://github.com/croffasia/itsaplan/issues/878)) ([cbca4c1](https://github.com/croffasia/itsaplan/commit/cbca4c13e426d6e6844b83d6636bff730ad5805d))
* **web:** tool sources draw their own create button and row ([#897](https://github.com/croffasia/itsaplan/issues/897)) ([a100f17](https://github.com/croffasia/itsaplan/commit/a100f17049a42e858b5db8770897a260ea196bb4))
* **worker:** telemetry reports daily activity totals ([#891](https://github.com/croffasia/itsaplan/issues/891)) ([ebd97aa](https://github.com/croffasia/itsaplan/commit/ebd97aab481e6477a7749dab3995a2a6934dc834))


### Bug Fixes

* **api:** accept overlapping run event batches ([#847](https://github.com/croffasia/itsaplan/issues/847)) ([217c11e](https://github.com/croffasia/itsaplan/commit/217c11e9a49b1f2569db471f1e5156d423743ab2))
* **api:** issue agent keys under a fixed name so long agent names work ([#850](https://github.com/croffasia/itsaplan/issues/850)) ([5b57e90](https://github.com/croffasia/itsaplan/commit/5b57e90f49e918d5b804e84138e181a4de5f5b8a))
* **api:** keep agents visible to their stored owner ([#841](https://github.com/croffasia/itsaplan/issues/841)) ([e9b98d3](https://github.com/croffasia/itsaplan/commit/e9b98d3cdeacc264d52f1b55de5b7181b44d3837))
* **api:** price each agent model call at the long-input rate its own input reaches ([#828](https://github.com/croffasia/itsaplan/issues/828)) ([4d96c03](https://github.com/croffasia/itsaplan/commit/4d96c034f234f1a1052b626b443a25a17be99f7b))
* keep the creator as agent owner when the runner scope changes ([#849](https://github.com/croffasia/itsaplan/issues/849)) ([cc33f9c](https://github.com/croffasia/itsaplan/commit/cc33f9c7d1d0bcc47096049f32b95cba3d4a4a3d))
* **runner:** resend a failed trace batch unchanged ([#825](https://github.com/croffasia/itsaplan/issues/825)) ([b6cecd9](https://github.com/croffasia/itsaplan/commit/b6cecd917e1623b04785b0f2a310cb95fd68c8a7))
* **web:** highlight only the open section in the god mode sidebar ([#879](https://github.com/croffasia/itsaplan/issues/879)) ([f0dc15e](https://github.com/croffasia/itsaplan/commit/f0dc15e67c8860632bdc078b7deda8f499a5dfe1))
* **web:** keep shifted wildcard schedules in UTC when needed ([#842](https://github.com/croffasia/itsaplan/issues/842)) ([9652e7d](https://github.com/croffasia/itsaplan/commit/9652e7d23ac8febe85c7bdfe02c6bb5078415635))
* **web:** keep the date picker the same height in every month ([#874](https://github.com/croffasia/itsaplan/issues/874)) ([148fae2](https://github.com/croffasia/itsaplan/commit/148fae28ada39a61f969bd747c12e2b6c7136f87))
* **web:** show desktop notifications from the installed app window when one is open ([#894](https://github.com/croffasia/itsaplan/issues/894)) ([73eafa8](https://github.com/croffasia/itsaplan/commit/73eafa8d3160b322f8735ef950b48a014d145821))
* **web:** show desktop notifications in a hidden tab, and only for new inbox items ([#887](https://github.com/croffasia/itsaplan/issues/887)) ([4a66e27](https://github.com/croffasia/itsaplan/commit/4a66e274def9f51624970d5b1ebc6539395eab30))
* **web:** show the subtasks of an issue that also has a parent ([#858](https://github.com/croffasia/itsaplan/issues/858)) ([c796c26](https://github.com/croffasia/itsaplan/commit/c796c261594e569e6e105ec4ce4bbb13b5e2527d))
* **web:** show the Tools section for external agents ([#896](https://github.com/croffasia/itsaplan/issues/896)) ([0e6fac2](https://github.com/croffasia/itsaplan/commit/0e6fac25d66420c0f2f1ac4682a3ae89294e8a3e))


### Documentation

* list agent workflows in the Pro table ([#816](https://github.com/croffasia/itsaplan/issues/816)) ([690551a](https://github.com/croffasia/itsaplan/commit/690551aca59ebee075472810d9f6ce26c4e75b89))
* rework the README ([#848](https://github.com/croffasia/itsaplan/issues/848)) ([9cd8d5e](https://github.com/croffasia/itsaplan/commit/9cd8d5ee444c5ad2ba724c694e872d18da9f1faa))
* show the current product screens in the README tour ([#876](https://github.com/croffasia/itsaplan/issues/876)) ([159691e](https://github.com/croffasia/itsaplan/commit/159691e30f0e71a169599596e90ba0f0823568a7))


### Chores

* **runner:** bump version to 0.8.1 ([#902](https://github.com/croffasia/itsaplan/issues/902)) ([848ae33](https://github.com/croffasia/itsaplan/commit/848ae33aea44eb4ba966a3c563afcb09ff1fd078))

## [1.10.0](https://github.com/croffasia/itsaplan/compare/v1.9.0...v1.10.0) (2026-11-05)


### Features

* agent run queues for teams and workspaces, with limits on concurrent runs ([#727](https://github.com/croffasia/itsaplan/issues/727)) ([62646c3](https://github.com/croffasia/itsaplan/commit/62646c340072ca2147bf3f42797e000356d4fdcb))
* agent_run.finished webhook event when an agent run ends ([#741](https://github.com/croffasia/itsaplan/issues/741)) ([30e31d5](https://github.com/croffasia/itsaplan/commit/30e31d5cc9234c9c46f3e4b980e3e5ff13644b9d))
* **agent-tools:** add Keenable web search and fetch tools for AI agents ([#738](https://github.com/croffasia/itsaplan/issues/738)) ([9e1e704](https://github.com/croffasia/itsaplan/commit/9e1e704335009f405c9f74d9bc709b374f09a38d))
* **api:** list_issues filters the issues held up by an open blocker ([#758](https://github.com/croffasia/itsaplan/issues/758)) ([85fbf9d](https://github.com/croffasia/itsaplan/commit/85fbf9d8f49822c8fe7416b74b130d58b0e7bcff))
* chat can be turned off per agent ([#749](https://github.com/croffasia/itsaplan/issues/749)) ([11f1ba9](https://github.com/croffasia/itsaplan/commit/11f1ba94644466bad8ff22bcb128b278a295c75f))
* each person arranges their own tab row ([#757](https://github.com/croffasia/itsaplan/issues/757)) ([0a9961f](https://github.com/croffasia/itsaplan/commit/0a9961f2c9ff6db42bd7706b65050c0648fe4d23))
* from address for a team's own email provider ([#740](https://github.com/croffasia/itsaplan/issues/740)) ([87e2759](https://github.com/croffasia/itsaplan/commit/87e2759c7ac8334166315b78ffb2d5aa2e197bc7))
* give agent schedules a permission of their own ([#809](https://github.com/croffasia/itsaplan/issues/809)) ([7185052](https://github.com/croffasia/itsaplan/commit/7185052d090a656773e2d99d054c745d2789308c))
* give internal agents and MCP the full set of document tools ([#813](https://github.com/croffasia/itsaplan/issues/813)) ([fdd9b69](https://github.com/croffasia/itsaplan/commit/fdd9b696ea8a255ced527014d2c5b326cfa5ee82))
* link directly to a comment ([#724](https://github.com/croffasia/itsaplan/issues/724)) ([6c43b36](https://github.com/croffasia/itsaplan/commit/6c43b368b6ebf042be53e5ba0ff1f9b6eaf547fe))
* private views ([#756](https://github.com/croffasia/itsaplan/issues/756)) ([49aa801](https://github.com/croffasia/itsaplan/commit/49aa8019927f1a21f45b443711f2960907197dde))
* publish project templates to the gallery at itsaplan.dev ([#796](https://github.com/croffasia/itsaplan/issues/796)) ([77c7e35](https://github.com/croffasia/itsaplan/commit/77c7e35b0cde8a93174facedd0bc373792796296))
* **runner:** add a Mastra Code preset ([#788](https://github.com/croffasia/itsaplan/issues/788)) ([9631902](https://github.com/croffasia/itsaplan/commit/96319025061a42e3e4e29e0341fbf83d7e2aba9f))
* save projects as team templates and create projects from them ([#763](https://github.com/croffasia/itsaplan/issues/763)) ([c7ef550](https://github.com/croffasia/itsaplan/commit/c7ef550b636349b6dfa6c6c52cdb7061d6faf4b7))
* share links that expire ([#786](https://github.com/croffasia/itsaplan/issues/786)) ([b618709](https://github.com/croffasia/itsaplan/commit/b618709f8f35aa51c97824f07571aa1928169776))
* system roles that the instance owner manages in god mode ([#726](https://github.com/croffasia/itsaplan/issues/726)) ([e6e7f77](https://github.com/croffasia/itsaplan/commit/e6e7f775c44a9275bd38c543c23a2f55b9cc9b2a))


### Improvements

* **api:** issue lists carry the estimate in points ([#773](https://github.com/croffasia/itsaplan/issues/773)) ([f92861c](https://github.com/croffasia/itsaplan/commit/f92861ccec4081d327090df04265699cee996372))
* **api:** list cycles across all readable projects ([#766](https://github.com/croffasia/itsaplan/issues/766)) ([3086ff0](https://github.com/croffasia/itsaplan/commit/3086ff0a8de2601041275789a8a5337f57558861))
* **api:** list issues across all readable projects by filters ([#767](https://github.com/croffasia/itsaplan/issues/767)) ([ec05355](https://github.com/croffasia/itsaplan/commit/ec05355eee4a31c59a4a4b62ff7c875abb591ed3))
* **api:** list issues with their time, status time and parent ([#765](https://github.com/croffasia/itsaplan/issues/765)) ([e61895a](https://github.com/croffasia/itsaplan/commit/e61895a0ab8bb4b885978c66d6f2ebcf208a4d89))
* **web:** settings show previews of forms and the requests portal ([#798](https://github.com/croffasia/itsaplan/issues/798)) ([4b482bc](https://github.com/croffasia/itsaplan/commit/4b482bc96b252222c45cda20a74382df0659d3fc))
* **web:** the MCP connection guide names the app it runs in ([#777](https://github.com/croffasia/itsaplan/issues/777)) ([07fdc27](https://github.com/croffasia/itsaplan/commit/07fdc27caad1717e68fc032678b69f8dadfe8bbd))


### Bug Fixes

* **agent-tools:** a Forgejo search finds the Gitea tools ([#812](https://github.com/croffasia/itsaplan/issues/812)) ([0305704](https://github.com/croffasia/itsaplan/commit/0305704a4458d0fafe2e1da4795b94c3d54c6395))
* **api:** a run claim takes no more runs than the free slots ([#761](https://github.com/croffasia/itsaplan/issues/761)) ([15cee22](https://github.com/croffasia/itsaplan/commit/15cee223664bbb2b909ea653f39055e536cfa2f4))
* **api:** enforce workspace run admission atomically ([#747](https://github.com/croffasia/itsaplan/issues/747)) ([0b0558b](https://github.com/croffasia/itsaplan/commit/0b0558b2b854c831dceb00feedda762681f46d09))
* **api:** god's Last seen keeps when a person last used the app ([#778](https://github.com/croffasia/itsaplan/issues/778)) ([038239c](https://github.com/croffasia/itsaplan/commit/038239c7ca26301616f0e57524acd0d919902bee))
* **api:** link a tool call's request to the one that reached /mcp ([#810](https://github.com/croffasia/itsaplan/issues/810)) ([69105b5](https://github.com/croffasia/itsaplan/commit/69105b573dce68edd1eadaba2534fdf2c571d477))
* **api:** progress and burnup leave out issues archived unfinished ([#801](https://github.com/croffasia/itsaplan/issues/801)) ([dea6db7](https://github.com/croffasia/itsaplan/commit/dea6db702c3f3fbf56aeea139ddde65c15ae511f))
* **api:** project analytics leave out archived issues ([#790](https://github.com/croffasia/itsaplan/issues/790)) ([6cb72c3](https://github.com/croffasia/itsaplan/commit/6cb72c3d643de405ed4ebe1b2ddbed46cac0ae97))
* **api:** strict MCP clients can call tools with nullable arguments ([#811](https://github.com/croffasia/itsaplan/issues/811)) ([e37ce5a](https://github.com/croffasia/itsaplan/commit/e37ce5ac8d4cf1c38e38eafa39c03caa5cfd508e))
* **auth:** bump better-auth to 1.7.16 for its OAuth sign-in fixes ([#799](https://github.com/croffasia/itsaplan/issues/799)) ([c595d1e](https://github.com/croffasia/itsaplan/commit/c595d1e650694fcc1cf7dfe1dd2afb0e81976eb0))
* update Bun runtime to 1.4.4 ([#750](https://github.com/croffasia/itsaplan/issues/750)) ([5405cb3](https://github.com/croffasia/itsaplan/commit/5405cb3280445234bda7260b867edcbc03611d34))
* **web:** a completed blocker no longer tints the card ([#771](https://github.com/croffasia/itsaplan/issues/771)) ([217a36d](https://github.com/croffasia/itsaplan/commit/217a36d6c79b622152715fcc5292b2ee44da1967))
* **web:** a dropped tab lands in its new place ([#753](https://github.com/croffasia/itsaplan/issues/753)) ([4fe810e](https://github.com/croffasia/itsaplan/commit/4fe810e7a6fa076aa4c7b89c23c83bf1418c94a8))
* **web:** hidden views open from their own menu ([#769](https://github.com/croffasia/itsaplan/issues/769)) ([96acad1](https://github.com/croffasia/itsaplan/commit/96acad1dcede5d56088c697d8b785d3ffc8179de))
* **web:** open General and the current project's team from the project switcher ([#743](https://github.com/croffasia/itsaplan/issues/743)) ([96a8e2b](https://github.com/croffasia/itsaplan/commit/96a8e2ba87cbb66709a10ee834dcb2948ec1e4b1))
* **web:** prevent document recovery tabs from acknowledging each other ([#751](https://github.com/croffasia/itsaplan/issues/751)) ([e86102b](https://github.com/croffasia/itsaplan/commit/e86102b8f33885f6e41bdec0081b5d1faf177d1e))
* **web:** show an empty state on empty boards and normalize shared view display ([#774](https://github.com/croffasia/itsaplan/issues/774)) ([4f2a4b4](https://github.com/croffasia/itsaplan/commit/4f2a4b4da4712926e41514d8caa4303aa5d8e776))
* **web:** signing out no longer flashes an empty app ([#781](https://github.com/croffasia/itsaplan/issues/781)) ([710f2bd](https://github.com/croffasia/itsaplan/commit/710f2bdee92ae21e950f2a79420c2f02c6ec6c14))
* **web:** stop the tab title loop on titles with extra whitespace ([#722](https://github.com/croffasia/itsaplan/issues/722)) ([73aadf9](https://github.com/croffasia/itsaplan/commit/73aadf9945ec4c8a23c749fb4f4dee25b036acb3))
* **web:** the shared issue page fits a phone screen ([#775](https://github.com/croffasia/itsaplan/issues/775)) ([59ee0c7](https://github.com/croffasia/itsaplan/commit/59ee0c76d56642f0ca7817c7df1c3711bb152a1e))
* **web:** the start page no longer stays on Loading forever ([#782](https://github.com/croffasia/itsaplan/issues/782)) ([9b85a0d](https://github.com/croffasia/itsaplan/commit/9b85a0d78c4f46d85a28f4b650b4d4a4247eb0c3))
* **web:** work item views stay fast with thousands of issues ([#795](https://github.com/croffasia/itsaplan/issues/795)) ([5a45d65](https://github.com/croffasia/itsaplan/commit/5a45d65e8cfcd07837311f4aaab57e161340118b))


### Performance

* **api:** agent tools declare each numeric argument once ([#783](https://github.com/croffasia/itsaplan/issues/783)) ([862063c](https://github.com/croffasia/itsaplan/commit/862063c8557d3baa4d86d3351d8b90fe0a21f5f7))
* **api:** load the board's issue details in parallel and by project ([#730](https://github.com/croffasia/itsaplan/issues/730)) ([d972e4e](https://github.com/croffasia/itsaplan/commit/d972e4e1b412a0204da2e0dde43fbf3a7dfad11d))
* **api:** read each project once in the access guards ([#728](https://github.com/croffasia/itsaplan/issues/728)) ([d54d0e2](https://github.com/croffasia/itsaplan/commit/d54d0e2c1ee4ce706e17a16abf47d4297c5cc397))
* **api:** read the sync markers without scanning every project ([#729](https://github.com/croffasia/itsaplan/issues/729)) ([e39c198](https://github.com/croffasia/itsaplan/commit/e39c19819d8b1aaf6ce7a2787dc660713f8106ff))
* refetch on tab focus only through the sync poll, index issue links ([#731](https://github.com/croffasia/itsaplan/issues/731)) ([911df91](https://github.com/croffasia/itsaplan/commit/911df91cba60f9ef876219c61cce3128a1383e6c))


### Refactoring

* **api:** let an extending build add to an internal agent before it works ([#797](https://github.com/croffasia/itsaplan/issues/797)) ([1539fe7](https://github.com/croffasia/itsaplan/commit/1539fe7a8504ed25f00f0f9cd8e6de92f27dfc76))
* **web:** let an extending build fold AI Team sections into one menu entry ([#764](https://github.com/croffasia/itsaplan/issues/764)) ([55e323e](https://github.com/croffasia/itsaplan/commit/55e323ee40cd769718cac3de483930887a48c13a))


### Documentation

* add a Pro banner to the README ([#791](https://github.com/croffasia/itsaplan/issues/791)) ([e816772](https://github.com/croffasia/itsaplan/commit/e81677211044e33f0eb2f05551295a5362eae61f))
* trim AGENTS.md to core rules and move the details to docs/dev ([#808](https://github.com/croffasia/itsaplan/issues/808)) ([be165e8](https://github.com/croffasia/itsaplan/commit/be165e8331b281a8b98188b6ee6feea2b3dd2ef2))


### Chores

* replace custom security-audit skill with Cloudflare's ([#770](https://github.com/croffasia/itsaplan/issues/770)) ([9c711a9](https://github.com/croffasia/itsaplan/commit/9c711a9cbdb26c009d0885d7f3a22eb8b3feb9bf))
* **runner:** bump version to 0.8.0 ([#814](https://github.com/croffasia/itsaplan/issues/814)) ([55684e8](https://github.com/croffasia/itsaplan/commit/55684e8084ceb369e16ab0ee23f83a7b64af2e7f))

## [1.9.0](https://github.com/croffasia/itsaplan/compare/v1.8.0...v1.9.0) (2026-10-27)


### Features

* add a calendar feed for shared saved views ([#706](https://github.com/croffasia/itsaplan/issues/706)) ([ffb74a4](https://github.com/croffasia/itsaplan/commit/ffb74a493dbc37557a32c4aa41706562628559c1))
* add GitHub issue and discussion tools for AI agents ([#669](https://github.com/croffasia/itsaplan/issues/669)) ([5137eed](https://github.com/croffasia/itsaplan/commit/5137eedcfd46737f3d3880793acf3d32f9733ba5))
* **api:** create checklist items in bulk ([#683](https://github.com/croffasia/itsaplan/issues/683)) ([fd5caf9](https://github.com/croffasia/itsaplan/commit/fd5caf9e913764f931233f01f9d0c520876dd199))
* import issues from Trello ([#716](https://github.com/croffasia/itsaplan/issues/716)) ([0452c1a](https://github.com/croffasia/itsaplan/commit/0452c1aa8cb749ce246daa99dbbdde498de013c3))
* let agents read attachment files and PDFs from a URL ([#687](https://github.com/croffasia/itsaplan/issues/687)) ([87b28d3](https://github.com/croffasia/itsaplan/commit/87b28d34e163ab27f05b616ac05a95d41a95b1c2))
* let the instance owner trust sites to frame public pages, and add seams for public pages and project settings sections ([#715](https://github.com/croffasia/itsaplan/issues/715)) ([b67e975](https://github.com/croffasia/itsaplan/commit/b67e97585ae69784ab7b54aee33900bb69d43ba6))
* mention people and agents in documents and their comments ([#710](https://github.com/croffasia/itsaplan/issues/710)) ([2d1c60b](https://github.com/croffasia/itsaplan/commit/2d1c60b90691d62b975e8cbfea4e3571c38b697e))
* search issues across all projects from the command palette and MCP ([#705](https://github.com/croffasia/itsaplan/issues/705)) ([f247383](https://github.com/croffasia/itsaplan/commit/f2473836c28e78b6d8ffc9cd958efcd3e41f591a))
* suggest people by name or address in the team invite dialog ([#717](https://github.com/croffasia/itsaplan/issues/717)) ([d5e0e5f](https://github.com/croffasia/itsaplan/commit/d5e0e5f93f0a6ca4946e54d5c75243cadaf2abe0))
* **web:** edit issue properties in place on the Table, as on the Timeline ([#718](https://github.com/croffasia/itsaplan/issues/718)) ([4733164](https://github.com/croffasia/itsaplan/commit/473316409c3d085349e5fbee1efd7050494c3156))
* **web:** show issue property columns on the Timeline and edit them in place ([#701](https://github.com/croffasia/itsaplan/issues/701)) ([5e7d099](https://github.com/croffasia/itsaplan/commit/5e7d099081f07598ec9404c0eb6f37806dd9693c))


### Improvements

* **web:** recolor full WIP columns, blocked cards and overdue dates ([#708](https://github.com/croffasia/itsaplan/issues/708)) ([35da634](https://github.com/croffasia/itsaplan/commit/35da634fb56271d8250f674cc12c1d9add2f1198))
* **web:** redesign the Display popover with animated icons ([#703](https://github.com/croffasia/itsaplan/issues/703)) ([79f7802](https://github.com/croffasia/itsaplan/commit/79f7802af892df8a1eaba190a02d2fe182fe6785))
* **web:** show the page outline beside the text and subpages in the breadcrumbs ([#709](https://github.com/croffasia/itsaplan/issues/709)) ([ad87c56](https://github.com/croffasia/itsaplan/commit/ad87c568d1a872f830a526bd9ace774eafd57217))


### Bug Fixes

* **api:** deleting an issue deletes its agents' memory threads ([#697](https://github.com/croffasia/itsaplan/issues/697)) ([02235dd](https://github.com/croffasia/itsaplan/commit/02235dd57a6cecffa62e0d6c054cb7b7df72e153))
* **api:** limit cross-project issue search to the agent run's own project ([#711](https://github.com/croffasia/itsaplan/issues/711)) ([d752ff5](https://github.com/croffasia/itsaplan/commit/d752ff5f0cef312b91bb9889a2f66a17a49b99f5))
* **api:** suggest only people the team takes an invite for ([#720](https://github.com/croffasia/itsaplan/issues/720)) ([051fcd0](https://github.com/croffasia/itsaplan/commit/051fcd06ddd4947f84076f70e3fcefcdb354e8a3))
* **invites:** surface received invitations on start and account pages ([#667](https://github.com/croffasia/itsaplan/issues/667)) ([bf6814f](https://github.com/croffasia/itsaplan/commit/bf6814fb066d40091797d31f86c85a761eefcd5b))
* keep live updates working when a user sees more than 20 projects ([#704](https://github.com/croffasia/itsaplan/issues/704)) ([8f5e80b](https://github.com/croffasia/itsaplan/commit/8f5e80bcd5d1c726d1aaeaa79e1a5a4b23b61c6e))
* pass pre-migration backup override through Helm ([#682](https://github.com/croffasia/itsaplan/issues/682)) ([523995a](https://github.com/croffasia/itsaplan/commit/523995a4d987e8e1d66b0f2ed8258ba7b0f04133))
* pin body-parser to 2.4.0 for GHSA-27r3-jxmh-p828 ([#688](https://github.com/croffasia/itsaplan/issues/688)) ([8cb287e](https://github.com/croffasia/itsaplan/commit/8cb287e0ce0ebd5ab5585381849215b038cbe5b9))
* update undici to 7.30.1 for GHSA-xjj6-f33q-929c ([#691](https://github.com/croffasia/itsaplan/issues/691)) ([e54133f](https://github.com/croffasia/itsaplan/commit/e54133f2bdc170e210b50594db1efcf5cd0e7e73))
* **web:** save document edits when the document ends with a list ([#702](https://github.com/croffasia/itsaplan/issues/702)) ([9689859](https://github.com/croffasia/itsaplan/commit/9689859f15db952caf6fbae6f59f5fca4c1a75f1))
* **web:** the sign-in page keeps its options through a sign-out ([#694](https://github.com/croffasia/itsaplan/issues/694)) ([c2cba00](https://github.com/croffasia/itsaplan/commit/c2cba0000ecd9b906e74254369b1b43cb3d9f132))


### Performance

* **api:** speed up the test setup ([#714](https://github.com/croffasia/itsaplan/issues/714)) ([f2fd339](https://github.com/croffasia/itsaplan/commit/f2fd339b375238fd9d781e3761ee5612b0512fe3))
* **web:** load the shell overlays and the chat panel on first open ([#689](https://github.com/croffasia/itsaplan/issues/689)) ([47fdf26](https://github.com/croffasia/itsaplan/commit/47fdf26546144c16479ff3e121b73d747dbb3868))
* **web:** load the transliteration tables on the first issue copy ([#695](https://github.com/croffasia/itsaplan/issues/695)) ([f3339c2](https://github.com/croffasia/itsaplan/commit/f3339c28809f1fe39dfdef3dbf6c7a9c5ea3bd83))


### Refactoring

* **web:** remove two unused settings components ([#690](https://github.com/croffasia/itsaplan/issues/690)) ([a16bec3](https://github.com/croffasia/itsaplan/commit/a16bec3bbe81c408edc1288237a10b0b1a42563d))


### Documentation

* add Pro purchase and contributors to README ([#684](https://github.com/croffasia/itsaplan/issues/684)) ([3c7712f](https://github.com/croffasia/itsaplan/commit/3c7712fc8f941f22c22db8cc45e36719138fd6f6))
* replace the README banner with the command palette design ([#699](https://github.com/croffasia/itsaplan/issues/699)) ([599af2b](https://github.com/croffasia/itsaplan/commit/599af2bbb5364e55f551dbea7c1736b7c3749eae))
* rework the README header and lead the Coolify guide with the published images ([#698](https://github.com/croffasia/itsaplan/issues/698)) ([ccca9d0](https://github.com/croffasia/itsaplan/commit/ccca9d094d69d1ded83fc44dc9620b18698a2d41))
* update the Pro edition section of the README ([#721](https://github.com/croffasia/itsaplan/issues/721)) ([df5b1c3](https://github.com/croffasia/itsaplan/commit/df5b1c3863e18529b8d1ddd9ac7562fc0544f77a))


### CI

* publish the Helm chart to GHCR as an OCI artifact ([#707](https://github.com/croffasia/itsaplan/issues/707)) ([2666e53](https://github.com/croffasia/itsaplan/commit/2666e53e1f4520c95cfca94e7a5249577bb7a6e2))


### Chores

* **worker:** report the build name in telemetry ([#719](https://github.com/croffasia/itsaplan/issues/719)) ([265457e](https://github.com/croffasia/itsaplan/commit/265457e5cea42ca059796b53d77036534e283113))

## [1.8.0](https://github.com/croffasia/itsaplan/compare/v1.7.0...v1.8.0) (2026-10-23)


### Features

* add Pro edition deploy files for Docker Compose, Coolify, and Helm ([#677](https://github.com/croffasia/itsaplan/issues/677)) ([a46ad1f](https://github.com/croffasia/itsaplan/commit/a46ad1f421b93965ce3e978ae09183071056ecd0))


### Bug Fixes

* update dependencies to close security advisories ([#678](https://github.com/croffasia/itsaplan/issues/678)) ([ee40e86](https://github.com/croffasia/itsaplan/commit/ee40e8618be3ea39f4c0ce65498ebe0ca917e887))
* **web:** update Next.js to 16.4.2 to close two security advisories ([#673](https://github.com/croffasia/itsaplan/issues/673)) ([8dbb687](https://github.com/croffasia/itsaplan/commit/8dbb68786f9d96c91726b4950e1c3202f001c44e))


### Documentation

* trim AGENTS.md to core agent rules and add the security-audit skill ([#670](https://github.com/croffasia/itsaplan/issues/670)) ([99e71e2](https://github.com/croffasia/itsaplan/commit/99e71e2ed0cbcdd72ad0ae21a65176956e6bf6f7))


### Chores

* **web:** add a slot for a screen after sign-in ([#672](https://github.com/croffasia/itsaplan/issues/672)) ([8c4b644](https://github.com/croffasia/itsaplan/commit/8c4b64473fcbc5d72baa41bb4195445e9a78336f))

## [1.7.0](https://github.com/croffasia/itsaplan/compare/v1.6.0...v1.7.0) (2026-10-22)


### Features

* add Traditional Chinese (Taiwan) locale ([#645](https://github.com/croffasia/itsaplan/issues/645)) ([e2d5595](https://github.com/croffasia/itsaplan/commit/e2d5595626edaa3ffa3ae08bcd83dab9520187e1))
* **api:** give agents the project activity feed and dated issue lists by period ([#634](https://github.com/croffasia/itsaplan/issues/634)) ([9a80a52](https://github.com/croffasia/itsaplan/commit/9a80a52bd853d130c9337cfa2bf8ce1654408cbf))
* configurable agent run time limit per agent and per instance ([#630](https://github.com/croffasia/itsaplan/issues/630)) ([1877b6e](https://github.com/croffasia/itsaplan/commit/1877b6eb404f9438dabd409993b0d48ee0e1c01e))
* inspect issue agent runs and show the runner queue ([#586](https://github.com/croffasia/itsaplan/issues/586)) ([e203f53](https://github.com/croffasia/itsaplan/commit/e203f539c11af2996d2176c7a2aa203082b96097))
* **web:** add inline checkboxes to issue descriptions ([#656](https://github.com/croffasia/itsaplan/issues/656)) ([7bb8858](https://github.com/croffasia/itsaplan/commit/7bb8858ba94d2c7cee7de06c7b4c52ab76d7bc5c))


### Bug Fixes

* **api:** keep agent execution within its claimed lease ([#646](https://github.com/croffasia/itsaplan/issues/646)) ([b6610ae](https://github.com/croffasia/itsaplan/commit/b6610ae958d08bdca8b69683a6e367946866b414))
* **api:** update Mastra to drop the vulnerable MCP server SDK ([#638](https://github.com/croffasia/itsaplan/issues/638)) ([7d39fd9](https://github.com/croffasia/itsaplan/commit/7d39fd96d4b7a5aeb03480535eddbe1386158db4))
* **auth:** refuse API keys on the account endpoints ([#627](https://github.com/croffasia/itsaplan/issues/627)) ([e81a49f](https://github.com/croffasia/itsaplan/commit/e81a49fa946c4675aca41b02482ef5922aed462b))
* **auth:** removing the mail provider also turns the sign-in links off ([#666](https://github.com/croffasia/itsaplan/issues/666)) ([d4c0003](https://github.com/croffasia/itsaplan/commit/d4c0003b4659e7f32aee2c62bf197ee6a5ccb660))
* **auth:** resolve the client IP behind a reverse proxy ([#624](https://github.com/croffasia/itsaplan/issues/624)) ([1ab827d](https://github.com/croffasia/itsaplan/commit/1ab827d16dfc278d872fe5de7f86792c1246dafd))
* clear completed-issue inbox notifications including unread ([#660](https://github.com/croffasia/itsaplan/issues/660)) ([c323853](https://github.com/croffasia/itsaplan/commit/c323853d6ef0084b845573baa5adf092ec1020ff))
* hide invite links from members who cannot send the invite ([#631](https://github.com/croffasia/itsaplan/issues/631)) ([27eddf3](https://github.com/croffasia/itsaplan/commit/27eddf396995894b9732dbba9637fb57733fa43b))
* **runner:** pass the task to opencode, pi and omp the way each CLI reads it ([#629](https://github.com/croffasia/itsaplan/issues/629)) ([38596ef](https://github.com/croffasia/itsaplan/commit/38596efec80afea5c2942cd0757e3860984f5e64))
* **runner:** preserve command results when final trace upload fails ([#648](https://github.com/croffasia/itsaplan/issues/648)) ([86da012](https://github.com/croffasia/itsaplan/commit/86da012f092e820fa120736fdee4f8e79d2cbad5))
* sign-in offers a deactivated account a new confirmation email ([#625](https://github.com/croffasia/itsaplan/issues/625)) ([5e897d5](https://github.com/croffasia/itsaplan/commit/5e897d575c609b64f11d302e59b9359f280404e3))
* **web:** add missing todoList key to zh-TW locale ([#657](https://github.com/croffasia/itsaplan/issues/657)) ([aea9265](https://github.com/croffasia/itsaplan/commit/aea92651da1a5fc808426c83fd6d75b4eb5092c6))
* **web:** auth forms show the server's English message for most refusals ([#637](https://github.com/croffasia/itsaplan/issues/637)) ([88e0c05](https://github.com/croffasia/itsaplan/commit/88e0c059ad60f904d6fbc44acea75f016c5411e7))
* **web:** bump markdown-it to 14.3.2 for GHSA-r7fv-28h4-cvq7 ([#628](https://github.com/croffasia/itsaplan/issues/628)) ([b2e3459](https://github.com/croffasia/itsaplan/commit/b2e3459a9a488388d4966260d27e7b1e112e2fab))
* **web:** recover passkey registration from stale sessions ([#663](https://github.com/croffasia/itsaplan/issues/663)) ([864b51a](https://github.com/croffasia/itsaplan/commit/864b51a3cf9f48181b5820433ca7dcc49b91a638))
* **web:** serve only avatar and attachment files from the media route ([#633](https://github.com/croffasia/itsaplan/issues/633)) ([9b039bd](https://github.com/croffasia/itsaplan/commit/9b039bda0fabcf571045fd7c6eb3d935fe34fd93))
* **web:** show provider errors in SSO-only registration ([#650](https://github.com/croffasia/itsaplan/issues/650)) ([29ff0d0](https://github.com/croffasia/itsaplan/commit/29ff0d0567390cac01c1f455cff9fbc36c08a8dc))
* **web:** show SVG attachment thumbnails without the image optimizer ([#661](https://github.com/croffasia/itsaplan/issues/661)) ([ee253dc](https://github.com/croffasia/itsaplan/commit/ee253dcca524402f10d4fc6726a921ccc1ab770c))
* **worker:** resume incomplete import Create batches ([#654](https://github.com/croffasia/itsaplan/issues/654)) ([d2ad9d6](https://github.com/croffasia/itsaplan/commit/d2ad9d67dddbdd823650c91e5383567097d7a0b8))
* **worker:** skip an issue link that already exists during a Linear import ([#635](https://github.com/croffasia/itsaplan/issues/635)) ([c04ab80](https://github.com/croffasia/itsaplan/commit/c04ab80498ad523c5c4a349ef538a079cbe80cdc))


### Performance

* **api:** bound project activity text for internal agents ([#643](https://github.com/croffasia/itsaplan/issues/643)) ([8160e1b](https://github.com/croffasia/itsaplan/commit/8160e1b88359411d6ce5893310e84527bc64fb2e))


### Documentation

* the README badge names [#8](https://github.com/croffasia/itsaplan/issues/8) on GitHub Trending ([#622](https://github.com/croffasia/itsaplan/issues/622)) ([5a42782](https://github.com/croffasia/itsaplan/commit/5a427826bc4cbace7f1bd5a6328e4e8f082e44a9))


### Chores

* **runner:** bump version to 0.7.0 and update the README ([#668](https://github.com/croffasia/itsaplan/issues/668)) ([74408d8](https://github.com/croffasia/itsaplan/commit/74408d8996086e52edfe501a26434b2227f85cf8))
* **web:** add slots for the sidebar mark and the sign-in brand panel ([#658](https://github.com/croffasia/itsaplan/issues/658)) ([6a9f71b](https://github.com/croffasia/itsaplan/commit/6a9f71b6f18bbcd439df6907fd4ec7e993b48169))

## [1.6.0](https://github.com/croffasia/itsaplan/compare/v1.5.0...v1.6.0) (2026-10-20)


### Features

* a person can see and disconnect the MCP clients connected to their account ([#574](https://github.com/croffasia/itsaplan/issues/574)) ([ae65485](https://github.com/croffasia/itsaplan/commit/ae654859b493e0bf128dd82762b6ea6a49c8a907))
* a separate public origin for incoming Git webhooks ([#592](https://github.com/croffasia/itsaplan/issues/592)) ([5c6ca8c](https://github.com/croffasia/itsaplan/commit/5c6ca8c17f2c202d3b482ebdd0ca71ba588c97c3))
* add Turkish locale support ([#616](https://github.com/croffasia/itsaplan/issues/616)) ([38b33d3](https://github.com/croffasia/itsaplan/commit/38b33d3f147d001afc049d13c84cfe2ef425cdcb))
* **api:** get_current_user tells an MCP client whose key it holds ([#576](https://github.com/croffasia/itsaplan/issues/576)) ([1c86105](https://github.com/croffasia/itsaplan/commit/1c8610530b8ae6a89a69ac58e18b07fdc2efd523))
* invites expire and can be renewed under a new link ([#541](https://github.com/croffasia/itsaplan/issues/541)) ([22f6952](https://github.com/croffasia/itsaplan/commit/22f69523a5691fcfad3c3adc52ecf6568d51b7f1))
* limit new accounts to allowed email domains ([#567](https://github.com/croffasia/itsaplan/issues/567)) ([ba76b92](https://github.com/croffasia/itsaplan/commit/ba76b9204148935cb4cbdb3b2e1515c5422f9172))
* send an external agent's tasks to an invocation URL ([#620](https://github.com/croffasia/itsaplan/issues/620)) ([bc5e8dd](https://github.com/croffasia/itsaplan/commit/bc5e8dd788a14e9ce958cc00046f585e46adf01f))
* team invites are emailed and can be sent again ([#555](https://github.com/croffasia/itsaplan/issues/555)) ([0768828](https://github.com/croffasia/itsaplan/commit/0768828b106ba99ccc621aafbdd46650b89ad76a))
* the api reports each request to an extension, god mode takes groups of sections, names are transliterated ([#598](https://github.com/croffasia/itsaplan/issues/598)) ([92e8fe1](https://github.com/croffasia/itsaplan/commit/92e8fe16252ded78e9b49a22032b57f64928eeb5))
* the instance mail provider can send through Microsoft 365 with OAuth ([#572](https://github.com/croffasia/itsaplan/issues/572)) ([e59b781](https://github.com/croffasia/itsaplan/commit/e59b7815582dde1a292186f5352d7ce26962c31d))
* **web:** a sign-in page under a name of its own at /login/&lt;name&gt; ([#608](https://github.com/croffasia/itsaplan/issues/608)) ([c42b0cd](https://github.com/croffasia/itsaplan/commit/c42b0cd1b02299779fec840a4f69b8f2ef63d019))
* **web:** a title for the sign-in form, and a workspace menu group below Settings ([#612](https://github.com/croffasia/itsaplan/issues/612)) ([fa68687](https://github.com/croffasia/itsaplan/commit/fa68687d70f6c50f16b0e9ba699cb127f6f724f3))
* **web:** add Persian (fa) translation ([#551](https://github.com/croffasia/itsaplan/issues/551)) ([181f0d3](https://github.com/croffasia/itsaplan/commit/181f0d314a1c6f74cb6c7f70e6d46af3a81a12d8))
* **web:** create a page from an uploaded Markdown file ([#613](https://github.com/croffasia/itsaplan/issues/613)) ([c5508e5](https://github.com/croffasia/itsaplan/commit/c5508e5d6fbc8fd596e573159aa443aad42caa28))
* **web:** the invite screen offers the instance's other sign-in methods ([#607](https://github.com/croffasia/itsaplan/issues/607)) ([0c927c8](https://github.com/croffasia/itsaplan/commit/0c927c8314a6c606817118e913771c3496bb287c))
* **web:** workspace settings and god mode show previews of the Cloud and Pro sections ([#599](https://github.com/croffasia/itsaplan/issues/599)) ([7cc9417](https://github.com/croffasia/itsaplan/commit/7cc94176228178ee72b47af118f3ae32a4831872))


### Improvements

* the project switcher shows workspaces and teams in a side pane and searches projects on the server ([#600](https://github.com/croffasia/itsaplan/issues/600)) ([5335027](https://github.com/croffasia/itsaplan/commit/533502706787699ab93c40282c38f4154f68e67b))
* **web:** browser tabs name the screen they show ([#594](https://github.com/croffasia/itsaplan/issues/594)) ([c66a061](https://github.com/croffasia/itsaplan/commit/c66a061a1f93afeb50d18decdc5eae1dc62acf46))
* **web:** the MCP consent screen names the client that asks ([#578](https://github.com/croffasia/itsaplan/issues/578)) ([d098c72](https://github.com/croffasia/itsaplan/commit/d098c720edbee643bde85288e4f9ce954f475f95))


### Bug Fixes

* allow deleting additional backlog states ([#590](https://github.com/croffasia/itsaplan/issues/590)) ([bf52251](https://github.com/croffasia/itsaplan/commit/bf52251541ebeaa1cfe42855badf2bf72e99aa7c))
* an MCP authorization error reaches the person instead of being lost ([#565](https://github.com/croffasia/itsaplan/issues/565)) ([9cf575e](https://github.com/croffasia/itsaplan/commit/9cf575e8b4cd7cb4f892c23b15c073fe402cf18c))
* **api:** link Gitea and Forgejo branches under /src/branch/ ([#611](https://github.com/croffasia/itsaplan/issues/611)) ([e579cd6](https://github.com/croffasia/itsaplan/commit/e579cd62e6de2ba69ec6b839f2728ddb113260dc))
* **api:** the MCP endpoint answers 405 to GET and DELETE instead of 404 ([#610](https://github.com/croffasia/itsaplan/issues/610)) ([db96dc3](https://github.com/croffasia/itsaplan/commit/db96dc39f5512ace820b9486ab942d981ff4661c))
* **auth:** the MCP clients that 1.5.0 refused register over OAuth again ([#614](https://github.com/croffasia/itsaplan/issues/614)) ([c46ec35](https://github.com/croffasia/itsaplan/commit/c46ec35af84d28488a439e7b3b39d1efb4ad3edb))
* **auth:** turning password sign-in off also stops reset links ([#577](https://github.com/croffasia/itsaplan/issues/577)) ([6bd8d58](https://github.com/croffasia/itsaplan/commit/6bd8d58dc1254d75e87a8f084a6147be82b76402))
* every team is in its owner's workspace ([#580](https://github.com/croffasia/itsaplan/issues/580)) ([fca1f8e](https://github.com/croffasia/itsaplan/commit/fca1f8ecdbce3f9bb5e368a44cf8a4c8192aa7d3))
* **web:** a refused sign-up says why, in the visitor's language ([#553](https://github.com/croffasia/itsaplan/issues/553)) ([80a8683](https://github.com/croffasia/itsaplan/commit/80a868355a5b6c2377fed895bb60f759a870fea9))
* **web:** archive a Docs page whose editing session did not open ([#615](https://github.com/croffasia/itsaplan/issues/615)) ([9258bb6](https://github.com/croffasia/itsaplan/commit/9258bb683516a56f1aa5ed62d9c3a7929f01e0ed))
* **web:** describe provider sign-up when password sign-in is off ([#617](https://github.com/croffasia/itsaplan/issues/617)) ([82d54d1](https://github.com/croffasia/itsaplan/commit/82d54d142850bf3f259402bf1e85e727dc8b4114))
* **web:** forgot-password page asks for an address with passwords off ([#618](https://github.com/croffasia/itsaplan/issues/618)) ([012c03a](https://github.com/croffasia/itsaplan/commit/012c03ae85cd74b3905e0808f3ffc7089f10b872))
* **web:** the comment @ menu offers only agents a mention would start ([#570](https://github.com/croffasia/itsaplan/issues/570)) ([16bac83](https://github.com/croffasia/itsaplan/commit/16bac83a5e1201ee2fa3bd13817a99841a017fc3))
* **web:** the Persian catalog carries the keys added after it was written ([#595](https://github.com/croffasia/itsaplan/issues/595)) ([a54d8c3](https://github.com/croffasia/itsaplan/commit/a54d8c3c4e88193777de0f75601d403c3b96bc1a))


### Refactoring

* **api:** let an extending build refuse internal agent work ([#557](https://github.com/croffasia/itsaplan/issues/557)) ([1e2e0d2](https://github.com/croffasia/itsaplan/commit/1e2e0d20f590000a0a9c8f5a46ca99ca26fd941c))


### Documentation

* the README shows the Trendshift badges ([#605](https://github.com/croffasia/itsaplan/issues/605)) ([e82bc56](https://github.com/croffasia/itsaplan/commit/e82bc56e37cecebc092c2e48fc76d8f5720b7979))


### Build

* **api:** the image no longer ships drizzle-kit, tsx and esbuild ([#560](https://github.com/croffasia/itsaplan/issues/560)) ([5fc48e9](https://github.com/croffasia/itsaplan/commit/5fc48e9f84f67fbc460f3886ea021c2e78c797ea))
* **web:** the release image no longer ships npm, npx, corepack or yarn ([#559](https://github.com/croffasia/itsaplan/issues/559)) ([b73a118](https://github.com/croffasia/itsaplan/commit/b73a118cd43b0f324cbf6bbbd864cfc0e86db9ec))


### Tests

* **api:** flush agent traces before the next test resets the database ([#558](https://github.com/croffasia/itsaplan/issues/558)) ([c6941b2](https://github.com/croffasia/itsaplan/commit/c6941b2fab711a3ea5574d9cdd861031771d061f))
* **api:** settle the import mapping before asserting its rejection ([#561](https://github.com/croffasia/itsaplan/issues/561)) ([d455060](https://github.com/croffasia/itsaplan/commit/d4550602f396febc974134bc0d24a4278b0b4831))
* **api:** the current user test creates its project in a team ([#587](https://github.com/croffasia/itsaplan/issues/587)) ([a6fef7d](https://github.com/croffasia/itsaplan/commit/a6fef7daa9b6fde44cc167feb77b1bb38db863f4))
* **api:** the held back run test no longer assumes which run goes first ([#579](https://github.com/croffasia/itsaplan/issues/579)) ([f70bff5](https://github.com/croffasia/itsaplan/commit/f70bff5284ea6057070e032f36cc8f36455a0d13))

## [1.5.0](https://github.com/croffasia/itsaplan/compare/v1.4.0...v1.5.0) (2026-10-13)


### Features

* **auth:** encrypt the OAuth access and refresh tokens at rest ([#517](https://github.com/croffasia/itsaplan/issues/517)) ([f1bd505](https://github.com/croffasia/itsaplan/commit/f1bd505e6ce57bb6aa45c3622268f091bf408157))
* **god:** deactivate an account without deleting it ([#536](https://github.com/croffasia/itsaplan/issues/536)) ([8a50052](https://github.com/croffasia/itsaplan/commit/8a500525f38044581755752efd01c62338857eee))
* let a workspace set its own model prices ([#528](https://github.com/croffasia/itsaplan/issues/528)) ([c777293](https://github.com/croffasia/itsaplan/commit/c777293dbaf268545df27af9a6f3f90156e159a3))
* let API_URL be a subdomain or a path on the web's host ([#519](https://github.com/croffasia/itsaplan/issues/519)) ([1ca1b0c](https://github.com/croffasia/itsaplan/commit/1ca1b0ccdc0bf19ce19c3d2a018af84e5728db50))
* show what agents spend, for a team and for a workspace ([#526](https://github.com/croffasia/itsaplan/issues/526)) ([efdc895](https://github.com/croffasia/itsaplan/commit/efdc8956de04bb2177a357f3b221526d02353b4b))
* **web:** add Korean localization ([#543](https://github.com/croffasia/itsaplan/issues/543)) ([846f33f](https://github.com/croffasia/itsaplan/commit/846f33f8cc9e36164a714a5e84adf2c61bea6584))
* **web:** make the web app installable ([#532](https://github.com/croffasia/itsaplan/issues/532)) ([87971fb](https://github.com/croffasia/itsaplan/commit/87971fb2f8a6945ff8228e87fa9c37603769c1fb))
* **web:** show the unread total on the app icon badge ([#533](https://github.com/croffasia/itsaplan/issues/533)) ([4f83bd3](https://github.com/croffasia/itsaplan/commit/4f83bd35eb36a5c195cd219315ed719da75b9d32))


### Bug Fixes

* **api:** a schedule patch without a status resumes a paused schedule ([#522](https://github.com/croffasia/itsaplan/issues/522)) ([8a33459](https://github.com/croffasia/itsaplan/commit/8a33459d1a2869211876c748b9bbd35ff6bf1b39))
* **api:** a timed-out agent run ends as failed ([#512](https://github.com/croffasia/itsaplan/issues/512)) ([bcab65d](https://github.com/croffasia/itsaplan/commit/bcab65dd6577ce43cf9ba46cfa34d592a790e121))
* **api:** an agent run that reaches maxSteps ends as failed ([#525](https://github.com/croffasia/itsaplan/issues/525)) ([dc5a94f](https://github.com/croffasia/itsaplan/commit/dc5a94f10ae4c38eb650bc12eefe21b6a5b20506))
* **auth:** store magic link tokens hashed ([#547](https://github.com/croffasia/itsaplan/issues/547)) ([c8d2ff9](https://github.com/croffasia/itsaplan/commit/c8d2ff981b07208af8e9988f9dcfef225bd06f10))
* **runner:** pass the effective timeout to agent commands ([#530](https://github.com/croffasia/itsaplan/issues/530)) ([dd12d78](https://github.com/croffasia/itsaplan/commit/dd12d7822a10f2d7d53c639fe346b5ce997d23d9))
* the @ menu offers agents a mention would leave silent ([#514](https://github.com/croffasia/itsaplan/issues/514)) ([8d8761f](https://github.com/croffasia/itsaplan/commit/8d8761fc1fb4bf8e54e1bc1fe754c970c5299a01))
* **web:** "Add member" offers Owner for an AI agent ([#511](https://github.com/croffasia/itsaplan/issues/511)) ([ada3652](https://github.com/croffasia/itsaplan/commit/ada3652fdfc740b0a27292af8aa8069e6192a2b8))
* **web:** add the missing Korean god mode messages ([#548](https://github.com/croffasia/itsaplan/issues/548)) ([05f2ca2](https://github.com/croffasia/itsaplan/commit/05f2ca2214b0aba86440da74d84dd60ba8889fef))
* **web:** prevent public shared views from redirecting to login ([#524](https://github.com/croffasia/itsaplan/issues/524)) ([76fac68](https://github.com/croffasia/itsaplan/commit/76fac68751ade91aeb2785d0afb20cee078a5a32))
* **web:** spelling mistakes in the es-ES catalog ([#510](https://github.com/croffasia/itsaplan/issues/510)) ([7af3688](https://github.com/croffasia/itsaplan/commit/7af368867de776821018476083f2ee55d4168172))
* **web:** the Security page offers a password change to an account without one ([#515](https://github.com/croffasia/itsaplan/issues/515)) ([67c7295](https://github.com/croffasia/itsaplan/commit/67c7295731807878dbc6bb8e32f27b2cfd5683ee))


### Refactoring

* **web:** move isForeignAgent out of the issue feature ([#520](https://github.com/croffasia/itsaplan/issues/520)) ([0937c33](https://github.com/croffasia/itsaplan/commit/0937c33a5c7ed3ce8c03d3a917d55a6978201a70))


### Documentation

* say self-hosting needs https and fix the helm note on an api path ([#527](https://github.com/croffasia/itsaplan/issues/527)) ([c67029c](https://github.com/croffasia/itsaplan/commit/c67029cf77d40b03d4779db83df5a3f317e7a8fe))


### Chores

* **api:** reword the comment on why a timed-out run is not retried ([#521](https://github.com/croffasia/itsaplan/issues/521)) ([ee8a95c](https://github.com/croffasia/itsaplan/commit/ee8a95cfbd0358d5c02bcf842d388722be7e8766))
* bump better-auth to 1.7.7 ([#550](https://github.com/croffasia/itsaplan/issues/550)) ([7b009d7](https://github.com/croffasia/itsaplan/commit/7b009d7d391c48bc1a825adc6466e91271eb71b4))
* bump dependencies across the workspace ([#546](https://github.com/croffasia/itsaplan/issues/546)) ([f336878](https://github.com/croffasia/itsaplan/commit/f336878fd9608ce93950323f2e5d030fe2554fbe))
* bump tiptap to 3.32.0 ([#549](https://github.com/croffasia/itsaplan/issues/549)) ([ec50667](https://github.com/croffasia/itsaplan/commit/ec506677e68a2ac4bc8633f388ed38a2bd384b9d))
* **runner:** bump version to 0.5.3 ([#545](https://github.com/croffasia/itsaplan/issues/545)) ([0f4dd4b](https://github.com/croffasia/itsaplan/commit/0f4dd4b2c1666f3aa11898cf95885ac750231e0d))
* **web:** add a slot for a notice under the top bar ([#529](https://github.com/croffasia/itsaplan/issues/529)) ([ff4768f](https://github.com/croffasia/itsaplan/commit/ff4768f9bf7a14ed05b6b3095f7e5dfcbc225991))

## [1.4.0](https://github.com/croffasia/itsaplan/compare/v1.3.0...v1.4.0) (2026-10-08)


### Features

* **agents:** per-agent reasoning effort for internal agents ([#501](https://github.com/croffasia/itsaplan/issues/501)) ([92dfb98](https://github.com/croffasia/itsaplan/commit/92dfb989f5eda19969d0155b5194676d0e33430c))
* **api:** expose team project creation through MCP ([#496](https://github.com/croffasia/itsaplan/issues/496)) ([f713340](https://github.com/croffasia/itsaplan/commit/f713340e0e725316c3bd413bea9c51c1d710382b))
* give workspace owners and admins access to every team and project ([#483](https://github.com/croffasia/itsaplan/issues/483)) ([c29acdf](https://github.com/croffasia/itsaplan/commit/c29acdf0f4f4f12ba4910b72bb5bd292afc5177f))
* **import:** import from Linear ([#495](https://github.com/croffasia/itsaplan/issues/495)) ([f3c5dc6](https://github.com/croffasia/itsaplan/commit/f3c5dc635820ea3c0a18b2b9d2cf960ee0912fbc))
* let a team owner delete a team ([#486](https://github.com/croffasia/itsaplan/issues/486)) ([a952a0d](https://github.com/croffasia/itsaplan/commit/a952a0daa07f528768b06db52078f14555e1c7ae))
* move an issue to another project of the same team ([#493](https://github.com/croffasia/itsaplan/issues/493)) ([7b4ff64](https://github.com/croffasia/itsaplan/commit/7b4ff6414315c96f2b843e389cef1ffdafe6fba9))
* personal workspaces, workspace settings and instance-wide SCIM ([#478](https://github.com/croffasia/itsaplan/issues/478)) ([a32ab66](https://github.com/croffasia/itsaplan/commit/a32ab660d45719ab67b6d19554b7cc0fc6e1cfe9))
* start an agent schedule when an issue enters a state ([#499](https://github.com/croffasia/itsaplan/issues/499)) ([1ce0a05](https://github.com/croffasia/itsaplan/commit/1ce0a058b2954e8098c0b577d5ecb7a2985abd95))
* **worker:** keep the source's created and updated dates on imported issues ([#476](https://github.com/croffasia/itsaplan/issues/476)) ([57fd090](https://github.com/croffasia/itsaplan/commit/57fd0902b82bd02e8a269b4f082148d68fcc30bf))


### Bug Fixes

* **api:** ship the PostgreSQL 18 client for the pre-migration backup ([#492](https://github.com/croffasia/itsaplan/issues/492)) ([fb9a858](https://github.com/croffasia/itsaplan/commit/fb9a8588a7cacc66771aa0f0ddb5c9ddbd3f2474))
* respect inbox filters in bulk notification actions ([#487](https://github.com/croffasia/itsaplan/issues/487)) ([169bf24](https://github.com/croffasia/itsaplan/commit/169bf240292ecf67bc7fc67d116cda79e37c8990))
* update dependencies with security advisories ([#497](https://github.com/croffasia/itsaplan/issues/497)) ([887a2c5](https://github.com/croffasia/itsaplan/commit/887a2c579bdbb76cb6eac782d78a8fb0bc3a86c3))
* update transitive dependencies with security advisories ([#490](https://github.com/croffasia/itsaplan/issues/490)) ([bf8465c](https://github.com/croffasia/itsaplan/commit/bf8465cd6525b9a4a814e5d5275680fa9aea3026))
* **web:** seed a Docs session from the stored Markdown, not the open editor ([#482](https://github.com/croffasia/itsaplan/issues/482)) ([445f324](https://github.com/croffasia/itsaplan/commit/445f32437ace616fe8874d3132bc1ea79ddf5b2f))
* **web:** show release notes above the document toolbar ([#481](https://github.com/croffasia/itsaplan/issues/481)) ([c90346b](https://github.com/croffasia/itsaplan/commit/c90346b518b0b61cd455e0b5493d9bee6ca669f1))
* **worker:** don't count a rate-limited tick as a failed attempt ([#494](https://github.com/croffasia/itsaplan/issues/494)) ([48b2426](https://github.com/croffasia/itsaplan/commit/48b2426de65ea2d0a098c0a27f8b8278bec42d7c))
* **worker:** keep distinct source issues with the same title apart ([#474](https://github.com/croffasia/itsaplan/issues/474)) ([a481f60](https://github.com/croffasia/itsaplan/commit/a481f602b687234b26a3c70cbb46cbb67bb74a20))
* **worker:** read an issue's comments before recording it as imported ([#475](https://github.com/croffasia/itsaplan/issues/475)) ([2358676](https://github.com/croffasia/itsaplan/commit/23586761707a8316f402505e201e47c14bea594c))


### Refactoring

* let an extending build add agent schedule types ([#503](https://github.com/croffasia/itsaplan/issues/503)) ([6d08194](https://github.com/croffasia/itsaplan/commit/6d0819449078896fc6c350ed4591da20167fa8c3))
* **web:** pass the core workspace sections through useWorkspaceSections ([#491](https://github.com/croffasia/itsaplan/issues/491)) ([f948617](https://github.com/croffasia/itsaplan/commit/f94861707d9938f87b5e8cd96bdfc324aa4d016c))
* **worker:** make the import pipeline source-neutral ([#477](https://github.com/croffasia/itsaplan/issues/477)) ([1acb20c](https://github.com/croffasia/itsaplan/commit/1acb20ccced4f2019fcc5ccb04f49fcdec9c2b8b))


### Documentation

* remove breaking-changes.md in favor of release notes ([#472](https://github.com/croffasia/itsaplan/issues/472)) ([ba331ae](https://github.com/croffasia/itsaplan/commit/ba331aee07c1483a0713e2f4c6538e8c9c934d45))


### Tests

* **api:** expect 409 when the workspace owner loses an ownership race ([#484](https://github.com/croffasia/itsaplan/issues/484)) ([dd559ad](https://github.com/croffasia/itsaplan/commit/dd559ad5665f662d543b0d222439d67e74de190b))

## [1.3.0](https://github.com/croffasia/itsaplan/compare/v1.2.1...v1.3.0) (2026-10-04)


### Features

* add workspaces above teams ([#468](https://github.com/croffasia/itsaplan/issues/468)) ([bd8a474](https://github.com/croffasia/itsaplan/commit/bd8a4740fa6f9d3be6d787ee77525e1acc30ca72))
* archive and restore projects ([#465](https://github.com/croffasia/itsaplan/issues/465)) ([59c83e3](https://github.com/croffasia/itsaplan/commit/59c83e3054128b444a0de70faec985343fb1171a))
* **web:** add issue copy submenu ([#451](https://github.com/croffasia/itsaplan/issues/451)) ([7cbaa78](https://github.com/croffasia/itsaplan/commit/7cbaa78672b578f8fc7082692fee3059c7b9c156))


### Bug Fixes

* **api:** serialize external agent chat replies by thread ([#461](https://github.com/croffasia/itsaplan/issues/461)) ([ed2eaac](https://github.com/croffasia/itsaplan/commit/ed2eaac8d961cd4f9c29a9efaf303b0db4f72ce3))
* **web:** keep Ctrl+B in text fields from toggling the sidebar ([#469](https://github.com/croffasia/itsaplan/issues/469)) ([451226c](https://github.com/croffasia/itsaplan/commit/451226c8cd5e5de030d0371a13c9c65093ac4580))
* **web:** scroll lists on touch instead of dragging cards on tablets ([#464](https://github.com/croffasia/itsaplan/issues/464)) ([91a30b2](https://github.com/croffasia/itsaplan/commit/91a30b2bb520cd76c94992ed71b6b4a6097c75ee))
* **worker:** reject a failed attachment download ([#471](https://github.com/croffasia/itsaplan/issues/471)) ([4fa48da](https://github.com/croffasia/itsaplan/commit/4fa48da0f5d44fbb253240cbd6a73fde0efbc689))

## [1.2.1](https://github.com/croffasia/itsaplan/compare/v1.2.0...v1.2.1) (2026-09-26)


### Bug Fixes

* let a project with a legacy key take a valid one ([#449](https://github.com/croffasia/itsaplan/issues/449)) ([c9e82d9](https://github.com/croffasia/itsaplan/commit/c9e82d9376cbfd253b1d29c878aeb23887ea97f9))

## [1.2.0](https://github.com/croffasia/itsaplan/compare/v1.1.0...v1.2.0) (2026-09-26)


### Features

* add tabs, counts and order to the issue activity feed ([#448](https://github.com/croffasia/itsaplan/issues/448)) ([ab78ffb](https://github.com/croffasia/itsaplan/commit/ab78ffbbf11a9d09282ac84cf06df94c1dad17ae))
* add team agent defaults and cap chat claim waits ([#425](https://github.com/croffasia/itsaplan/issues/425)) ([942a40c](https://github.com/croffasia/itsaplan/commit/942a40cef274667c85db21c45621963f0ba22cb7))
* **api:** let MCP assistants open and view attachment images ([#431](https://github.com/croffasia/itsaplan/issues/431)) ([9a030c2](https://github.com/croffasia/itsaplan/commit/9a030c2d3026ee4f836eba4966d657e2c675e9ee))
* **dashboards:** add a burnup widget with a projected completion date ([#285](https://github.com/croffasia/itsaplan/issues/285)) ([6246152](https://github.com/croffasia/itsaplan/commit/62461525eff28f9ce0759e456b9735d46ee7a518))
* enrich webhook payloads and cap webhook response reads ([#446](https://github.com/croffasia/itsaplan/issues/446)) ([dd4d0b5](https://github.com/croffasia/itsaplan/commit/dd4d0b54433bfb5212623a0b2b0141e09caf5325))
* per-team project keys and team-first URLs ([#433](https://github.com/croffasia/itsaplan/issues/433)) ([79e6675](https://github.com/croffasia/itsaplan/commit/79e66756debadb2cf0f8fb1a5ce2aa3f4603da3b))
* replace MinIO with RustFS for attachment storage ([#437](https://github.com/croffasia/itsaplan/issues/437)) ([e063a15](https://github.com/croffasia/itsaplan/commit/e063a152857e5b754d7b40d4bce5f623dda5250a))
* share Git provider connections across a team ([#426](https://github.com/croffasia/itsaplan/issues/426)) ([86a8b18](https://github.com/croffasia/itsaplan/commit/86a8b18acdda00362d937fe79899d4b6f266c1bb))
* **web:** filter subtasks by state and change state from issue rows ([#443](https://github.com/croffasia/itsaplan/issues/443)) ([08647f4](https://github.com/croffasia/itsaplan/commit/08647f4c1b909e33310f320bbcf6f22b68e1cd52))
* **web:** link issue identifiers and highlight mentions of the viewer ([#435](https://github.com/croffasia/itsaplan/issues/435)) ([6d71dca](https://github.com/croffasia/itsaplan/commit/6d71dca523f380b05c2a6458015b058ee5237f3f))


### Improvements

* **web:** redesign the project switcher dropdown ([#439](https://github.com/croffasia/itsaplan/issues/439)) ([8080f6a](https://github.com/croffasia/itsaplan/commit/8080f6a5b3dd91eb2c372fb7a626d779e8fd0aab))
* **web:** show project keys and last activity under the name in the switcher ([#445](https://github.com/croffasia/itsaplan/issues/445)) ([384f862](https://github.com/croffasia/itsaplan/commit/384f862e6df93c3b2dbcce034abbd66a4357e3bf))
* **web:** show the burnup forecast range by default ([#442](https://github.com/croffasia/itsaplan/issues/442)) ([2c64d57](https://github.com/croffasia/itsaplan/commit/2c64d570649f444957452daca231d84b06acc8fa))


### Bug Fixes

* **api:** send x-opencode-session to OpenCode Go ([#440](https://github.com/croffasia/itsaplan/issues/440)) ([4c5c4a6](https://github.com/croffasia/itsaplan/commit/4c5c4a67a18733cd4744c54e1352c4405c4a290c))
* run migrations as a separate step before the apps start ([#444](https://github.com/croffasia/itsaplan/issues/444)) ([9425514](https://github.com/croffasia/itsaplan/commit/942551408ab6c59875ababe7a9b825fea35391d9))
* **runner:** keep chat tool text within the 32000 character limit ([#424](https://github.com/croffasia/itsaplan/issues/424)) ([4dd4e8a](https://github.com/croffasia/itsaplan/commit/4dd4e8a5c38168a6ee6cf8e31da62a26967bfc4c))

## [1.1.0](https://github.com/croffasia/itsaplan/compare/v1.0.0...v1.1.0) (2026-09-23)


### Features

* add personal activity scope to the pulse widget ([#384](https://github.com/croffasia/itsaplan/issues/384)) ([945fef2](https://github.com/croffasia/itsaplan/commit/945fef2858b42f0edc3564f8200c9ef82841b2c4))
* add personal project navigation and discovery ([#365](https://github.com/croffasia/itsaplan/issues/365)) ([8c5cbdf](https://github.com/croffasia/itsaplan/commit/8c5cbdf5854367ffb9279597de1389d3d6483d2c))
* implement Plane import/export with job management and UI ([#389](https://github.com/croffasia/itsaplan/issues/389)) ([88a43a9](https://github.com/croffasia/itsaplan/commit/88a43a9197f46c43a68d41c9f69ded829fcad74f))
* improve Docs navigation and collaborative editing ([#386](https://github.com/croffasia/itsaplan/issues/386)) ([0ff436b](https://github.com/croffasia/itsaplan/commit/0ff436b1982e15175c9068cb04c8c62a26e20be1))
* open sign-up on a fresh instance and offer a data reset in setup ([#410](https://github.com/croffasia/itsaplan/issues/410)) ([1a74321](https://github.com/croffasia/itsaplan/commit/1a743218fd0ff09714ee8acb71ccbc07b76483a2))
* **runner:** add Pi and Oh My Pi unattended presets ([#421](https://github.com/croffasia/itsaplan/issues/421)) ([1956a14](https://github.com/croffasia/itsaplan/commit/1956a144551f87747d76e7a4a48b453918699546))


### Improvements

* load visible mobile link previews with backend caching ([#393](https://github.com/croffasia/itsaplan/issues/393)) ([f3bd992](https://github.com/croffasia/itsaplan/commit/f3bd992c000a5d5e5751bc95644e820cab941d93))
* **web:** confirm before deleting an attachment ([#415](https://github.com/croffasia/itsaplan/issues/415)) ([2aa58ec](https://github.com/croffasia/itsaplan/commit/2aa58ec689704c7e26b94643a25ca522fd45dca8))
* **web:** show subtask progress bar inline in the card header ([#419](https://github.com/croffasia/itsaplan/issues/419)) ([f063c5d](https://github.com/croffasia/itsaplan/commit/f063c5d7575c53d4cfa4523ff88f1dcf0145e919))
* **web:** split Import/Export into tabs with a source picker ([#420](https://github.com/croffasia/itsaplan/issues/420)) ([e21d56d](https://github.com/croffasia/itsaplan/commit/e21d56d2413e5806a6823aca009ff2f244bc64d0))


### Bug Fixes

* **api:** bound issue texts and make the mention scan linear ([#353](https://github.com/croffasia/itsaplan/issues/353)) ([03ee5a8](https://github.com/croffasia/itsaplan/commit/03ee5a88b52a340828ab354706c06ddd33524807))
* **charts:** use quay.io MinIO images in Helm chart values ([#405](https://github.com/croffasia/itsaplan/issues/405)) ([e55907e](https://github.com/croffasia/itsaplan/commit/e55907eb8b68fdc9acf237e35ddc9b937c5d40da))
* **web:** keep dashboard overview accessible ([#385](https://github.com/croffasia/itsaplan/issues/385)) ([9bbf0aa](https://github.com/croffasia/itsaplan/commit/9bbf0aa81e49f03e094b56b65d28e9dc318743e5))
* **web:** open description links on touch taps ([#391](https://github.com/croffasia/itsaplan/issues/391)) ([0110de8](https://github.com/croffasia/itsaplan/commit/0110de89e6fc1c21a85ebe33050b730f2ee558fa))
* **web:** preserve touch scrolling in the project picker ([#416](https://github.com/croffasia/itsaplan/issues/416)) ([732ca67](https://github.com/croffasia/itsaplan/commit/732ca673d08d8c3a48c9f50ded7497d21dc3ae7e))
* **web:** restore image annotation on new and existing issues ([#407](https://github.com/croffasia/itsaplan/issues/407)) ([63c41cd](https://github.com/croffasia/itsaplan/commit/63c41cd2aee6ead486c58d3ba9a308bfe309e162))


### Chores

* remove unused PR screenshots ([#418](https://github.com/croffasia/itsaplan/issues/418)) ([03868b7](https://github.com/croffasia/itsaplan/commit/03868b7b3664aefccf6cfd4d4aa5f7a0d673c168))

## [1.0.0](https://github.com/croffasia/itsaplan/compare/v0.17.0...v1.0.0) (2026-09-15)


### ⚠ BREAKING CHANGES

* group projects into teams ([#321](https://github.com/croffasia/itsaplan/issues/321))

### Features

* add Spanish es-ES localization ([#337](https://github.com/croffasia/itsaplan/issues/337)) ([ecc1f9e](https://github.com/croffasia/itsaplan/commit/ecc1f9e008bbf50755fd47b795d0c1365cbc97d6))
* **api:** expose rename, delete and reorder checklist MCP tools ([#351](https://github.com/croffasia/itsaplan/issues/351)) ([77b7b4d](https://github.com/croffasia/itsaplan/commit/77b7b4dda6f2af465526ff9b07592696da6b54c0))
* **api:** expose structured MCP results and retry metadata ([#368](https://github.com/croffasia/itsaplan/issues/368)) ([026b0f5](https://github.com/croffasia/itsaplan/commit/026b0f5caa24363f8b7771bae0dc5e790ce1b442))
* attach files and link Docs to an initiative ([#328](https://github.com/croffasia/itsaplan/issues/328)) ([a08a7cf](https://github.com/croffasia/itsaplan/commit/a08a7cfa3f73ca040f0a9e5ffff102677904fd4e))
* edit and delete comments on an issue ([#326](https://github.com/croffasia/itsaplan/issues/326)) ([5fe1462](https://github.com/croffasia/itsaplan/commit/5fe1462daaeb879a50da6456caac03bb7edc5322))
* **god:** teams directory with a team detail panel ([#343](https://github.com/croffasia/itsaplan/issues/343)) ([c0188de](https://github.com/croffasia/itsaplan/commit/c0188de5bdd75f6f5f391cb3c7299f11fcc7d719))
* group projects into teams ([#321](https://github.com/croffasia/itsaplan/issues/321)) ([39942a7](https://github.com/croffasia/itsaplan/commit/39942a74f4f2123e2c2fe32c68464590238366c4))
* paste markdown into the editors ([#330](https://github.com/croffasia/itsaplan/issues/330)) ([c4f5cd0](https://github.com/croffasia/itsaplan/commit/c4f5cd0166fa15161a6c2e652552c5dd522c20d2))
* preview public and internal links in Markdown editors ([#366](https://github.com/croffasia/itsaplan/issues/366)) ([f18e60e](https://github.com/croffasia/itsaplan/commit/f18e60ea5de58285e030ba95a76837f9797d64c8))
* trust addresses from sign-in providers when linking accounts ([#342](https://github.com/croffasia/itsaplan/issues/342)) ([0fad29a](https://github.com/croffasia/itsaplan/commit/0fad29aaf390072899fd07e88b19aaf0f6dd131d))
* **web:** add Indonesia as an interface language ([#363](https://github.com/croffasia/itsaplan/issues/363)) ([2dff3de](https://github.com/croffasia/itsaplan/commit/2dff3de37840387808d8390cbca0ebffce34e9a3))
* **web:** add Portuguese (Brazil) as an interface language ([#334](https://github.com/croffasia/itsaplan/issues/334)) ([71f1e4f](https://github.com/croffasia/itsaplan/commit/71f1e4f42a1ec4050f8587934c3e680b911e3797))
* **web:** create an initiative from the issue's initiative picker ([#322](https://github.com/croffasia/itsaplan/issues/322)) ([0f128e7](https://github.com/croffasia/itsaplan/commit/0f128e7f416527dda0f1024ab48081a1250fe63c))
* **web:** create an initiative from the palette or a hotkey ([#329](https://github.com/croffasia/itsaplan/issues/329)) ([c38d121](https://github.com/croffasia/itsaplan/commit/c38d12196680822e5bd99f6d581fe6846623b905))
* **web:** fold the subtasks under a card, row or timeline row ([#382](https://github.com/croffasia/itsaplan/issues/382)) ([d5e6b5b](https://github.com/croffasia/itsaplan/commit/d5e6b5bd670808d906b2b875b120b2fb637b8813))
* **web:** open inbox issues as full pages ([#383](https://github.com/croffasia/itsaplan/issues/383)) ([f44fc14](https://github.com/croffasia/itsaplan/commit/f44fc14b8eb60ff84c18171bccbed14d3f8bcdc9))
* **web:** security headers and disable x-powered-by ([#346](https://github.com/croffasia/itsaplan/issues/346)) ([160be7a](https://github.com/croffasia/itsaplan/commit/160be7a098ba1484c70632a5091c33761d11390a))
* **web:** view and copy raw markdown of agent instructions ([#344](https://github.com/croffasia/itsaplan/issues/344)) ([78d9806](https://github.com/croffasia/itsaplan/commit/78d9806743cbd739e1ff80943b2550e0aa19aedf))


### Improvements

* page and search the team roles and projects lists ([#339](https://github.com/croffasia/itsaplan/issues/339)) ([39f7cbf](https://github.com/croffasia/itsaplan/commit/39f7cbf3361bb1bfae07eb3216e0e359437821cb))
* **web:** show an empty state on every members tab ([#323](https://github.com/croffasia/itsaplan/issues/323)) ([742e43d](https://github.com/croffasia/itsaplan/commit/742e43dfd2e6682b3fc41c20fb5889bd96a5dd2f))


### Bug Fixes

* **api:** check column ownership before the WIP limit on bulk issue update ([#350](https://github.com/croffasia/itsaplan/issues/350)) ([8e33c04](https://github.com/croffasia/itsaplan/commit/8e33c04ece1a07903eb37fa1a0917bbd04a12382))
* **api:** let only the creator delete a note board ([#348](https://github.com/croffasia/itsaplan/issues/348)) ([5edd3b4](https://github.com/croffasia/itsaplan/commit/5edd3b4e3b33d68e3329959d0826397b39f9c262))
* **api:** scope a label's groupId to the project ([#349](https://github.com/croffasia/itsaplan/issues/349)) ([f7b0933](https://github.com/croffasia/itsaplan/commit/f7b09331bd63ec48c34742fbcacd6828288f5c96))
* **api:** serialize team ownership changes ([#387](https://github.com/croffasia/itsaplan/issues/387)) ([5181d7b](https://github.com/croffasia/itsaplan/commit/5181d7b15b256b97c0430761219d216e5b898f9a))
* **auth:** enforce email verification on sign-up ([#360](https://github.com/croffasia/itsaplan/issues/360)) ([50dfa20](https://github.com/croffasia/itsaplan/commit/50dfa20bebad7a815272e23925cc6b31730939dc))
* **auth:** revoke sessions on password reset and expire API keys ([#358](https://github.com/croffasia/itsaplan/issues/358)) ([0e6e5b8](https://github.com/croffasia/itsaplan/commit/0e6e5b8b19d10addf6ed8fc2f39664a1e1eaad7b))
* **db:** resolve the migration directory as a filesystem path ([#364](https://github.com/croffasia/itsaplan/issues/364)) ([0eb77d1](https://github.com/croffasia/itsaplan/commit/0eb77d110499f7c37212d9631231aabec2f8ffd4))
* **net:** allow operators to trust named hosts that resolve privately ([#317](https://github.com/croffasia/itsaplan/issues/317)) ([257c817](https://github.com/croffasia/itsaplan/commit/257c817dba7644398767d886a61d78b08ad0c1b9))
* **net:** send a User-Agent from pinnedFetch ([#332](https://github.com/croffasia/itsaplan/issues/332)) ([fa5a519](https://github.com/croffasia/itsaplan/commit/fa5a519ef6ed0c20995a3b570483a1343757151b))
* reject an issue due date before its start date ([#325](https://github.com/croffasia/itsaplan/issues/325)) ([5bfb34e](https://github.com/croffasia/itsaplan/commit/5bfb34e7a5c4b5b01c36e15c00b9efc33ff12fe1))
* restore MinIO image pulls through Quay ([#390](https://github.com/croffasia/itsaplan/issues/390)) ([05cbd45](https://github.com/croffasia/itsaplan/commit/05cbd45e16f0aeb17fbf6427eeb6ab9a843c2e72))
* **web:** add missing Indonesian API key expiry strings ([#380](https://github.com/croffasia/itsaplan/issues/380)) ([5846063](https://github.com/croffasia/itsaplan/commit/5846063edfae107bb8adda4528cae43c27e62e8b))
* **web:** add the missing Spanish start-subtasks-collapsed string ([#403](https://github.com/croffasia/itsaplan/issues/403)) ([660f90a](https://github.com/croffasia/itsaplan/commit/660f90aad4a327722a6d1ab6186d32dc8865fd53))
* **web:** allowlist the img style attribute in the editor ([#347](https://github.com/croffasia/itsaplan/issues/347)) ([6ba7aa2](https://github.com/croffasia/itsaplan/commit/6ba7aa2de2bdd38ad69a7083958a397592404c40))
* **web:** bump next to 16.3.4 for the image optimization advisories ([#345](https://github.com/croffasia/itsaplan/issues/345)) ([2bb130b](https://github.com/croffasia/itsaplan/commit/2bb130b06b16f57d7aaec536fdb85664a39c6988))
* **web:** call AI agents agents, not teammates ([#335](https://github.com/croffasia/itsaplan/issues/335)) ([6cf6b83](https://github.com/croffasia/itsaplan/commit/6cf6b8380b2a5a0b67a429f4fb543210b84fbe41))
* **web:** make note links clearly navigable ([#367](https://github.com/croffasia/itsaplan/issues/367)) ([6bf6106](https://github.com/croffasia/itsaplan/commit/6bf6106e0dc54aa6072fc04623b74f6a3277fcfa))
* **web:** stop the redirect loop on a stale session cookie ([#319](https://github.com/croffasia/itsaplan/issues/319)) ([2e392a3](https://github.com/croffasia/itsaplan/commit/2e392a3f4c769a7e766358f55ce9e67a6e51a249))


### Refactoring

* replace the internal api routes with direct database access ([#373](https://github.com/croffasia/itsaplan/issues/373)) ([6c47619](https://github.com/croffasia/itsaplan/commit/6c4761964580f105db45c1b36a98dc3cd396805f))
* share the editor and attachment parts between issues and initiatives ([#327](https://github.com/croffasia/itsaplan/issues/327)) ([b862e7f](https://github.com/croffasia/itsaplan/commit/b862e7f4defb862f026802df5f5d2af96e3057f9))
* **web:** split the API client by domain ([#340](https://github.com/croffasia/itsaplan/issues/340)) ([620db84](https://github.com/croffasia/itsaplan/commit/620db84a041a24b344fa7edf92c473c22f212f9c))


### Build

* sync helm chart appVersion via release-please ([#338](https://github.com/croffasia/itsaplan/issues/338)) ([9f96ad9](https://github.com/croffasia/itsaplan/commit/9f96ad991014dfba69a978fb93995e595065ff63))


### CI

* audit dependencies in CI, drop dependabot ([#374](https://github.com/croffasia/itsaplan/issues/374)) ([fc084fc](https://github.com/croffasia/itsaplan/commit/fc084fcba6502d2c841f5b7dc7ad66901c1fb14b))


### Chores

* **deps:** refresh vulnerable dependencies, add npm scanning ([#359](https://github.com/croffasia/itsaplan/issues/359)) ([b196bfd](https://github.com/croffasia/itsaplan/commit/b196bfd6c7c3baedb8347cca6ced58135c08956c))

## [0.17.0](https://github.com/croffasia/itsaplan/compare/v0.16.0...v0.17.0) (2026-09-06)


### Features

* add issue templates ([#267](https://github.com/croffasia/itsaplan/issues/267)) ([92ed56c](https://github.com/croffasia/itsaplan/commit/92ed56c2ccfdafa54204c4a21d7fc7b7e8903f7b))
* add native OAuth MCP support ([#251](https://github.com/croffasia/itsaplan/issues/251)) ([8645306](https://github.com/croffasia/itsaplan/commit/86453066c32a5150521a2cd20e13238a321e983b))
* add project Docs and watcher management ([#274](https://github.com/croffasia/itsaplan/issues/274)) ([740dbfd](https://github.com/croffasia/itsaplan/commit/740dbfd1e2db822bae81842bc58de5246eddb89d))
* interactive setup for try it, develop, and env generation ([#314](https://github.com/croffasia/itsaplan/issues/314)) ([cdc8e15](https://github.com/croffasia/itsaplan/commit/cdc8e15052f6703d25a106bdaccac24ab296e7f9))
* link and create pull requests from issues ([#279](https://github.com/croffasia/itsaplan/issues/279)) ([513d084](https://github.com/croffasia/itsaplan/commit/513d0842a5fdffca93e4b8e5d95c1179a792f971))
* **web:** add French translation ([#270](https://github.com/croffasia/itsaplan/issues/270)) ([013a775](https://github.com/croffasia/itsaplan/commit/013a7758f1d34603372cf8dfcc39e95927913fc3))


### Improvements

* **web:** line tabs, borderless cards and clearer text on the MCP page ([#308](https://github.com/croffasia/itsaplan/issues/308)) ([fcfdcc7](https://github.com/croffasia/itsaplan/commit/fcfdcc7605047bcda82046bca15c569f0685827e))


### Bug Fixes

* **api:** answer 400 instead of 500 when an unauthenticated route gets malformed input ([#297](https://github.com/croffasia/itsaplan/issues/297)) ([22a9b6b](https://github.com/croffasia/itsaplan/commit/22a9b6b0d3fb5299902d31ed14bbd494033bf0d8))
* **api:** apply the instance mcp default when a project is copied ([#291](https://github.com/croffasia/itsaplan/issues/291)) ([a010cb2](https://github.com/croffasia/itsaplan/commit/a010cb23b0cf2588f5530ca640e8239fda71e979))
* **api:** bound the auto-archive day count ([#304](https://github.com/croffasia/itsaplan/issues/304)) ([e6ac5c2](https://github.com/croffasia/itsaplan/commit/e6ac5c291138a51104fc9e25099644fec5776657))
* **api:** clear the failure counter when a webhook is switched back on ([#298](https://github.com/croffasia/itsaplan/issues/298)) ([927f471](https://github.com/croffasia/itsaplan/commit/927f471f37d78dafe686b83884bd14b6e4fd349a))
* **api:** correct generated API documentation ([#277](https://github.com/croffasia/itsaplan/issues/277)) ([5501cee](https://github.com/croffasia/itsaplan/commit/5501ceeabf669f4e9b999eb12a8dd03236091864))
* **api:** drop inbox notifications from projects the user left ([#310](https://github.com/croffasia/itsaplan/issues/310)) ([fcc477b](https://github.com/croffasia/itsaplan/commit/fcc477b86915c40d8b8714da09635727579e26cf))
* **api:** keep a rejected option list from creating a field, and name the right permission ([#312](https://github.com/croffasia/itsaplan/issues/312)) ([7829a2f](https://github.com/croffasia/itsaplan/commit/7829a2f3ddc4c47364d824d8ea766855c2b536ab))
* **api:** keep the failed statement out of error responses ([#311](https://github.com/croffasia/itsaplan/issues/311)) ([721cb18](https://github.com/croffasia/itsaplan/commit/721cb18dddbd1c07c2f1412465c2b534babe309e))
* **api:** let a tool send the body its route requires ([#302](https://github.com/croffasia/itsaplan/issues/302)) ([10daff5](https://github.com/croffasia/itsaplan/commit/10daff5eb08f3fc69462c66605f6cb9fd7099221))
* **api:** reject a date that is not a calendar day ([#303](https://github.com/croffasia/itsaplan/issues/303)) ([ddb5f10](https://github.com/croffasia/itsaplan/commit/ddb5f10f636d3d38f730ba556e01b0391e9d4d46))
* **api:** validate every date that reaches a date column ([#307](https://github.com/croffasia/itsaplan/issues/307)) ([e4ad867](https://github.com/croffasia/itsaplan/commit/e4ad867c9b61cfda42ecd5a448baf90d3c5c465f))
* **git:** attach post-merge release pipelines ([#275](https://github.com/croffasia/itsaplan/issues/275)) ([ad895a4](https://github.com/croffasia/itsaplan/commit/ad895a4c12895c68cb45e41dd89fb5a8841abbe7))
* pin the resolved address for server-side fetches and reject IPv4-mapped private addresses ([#313](https://github.com/croffasia/itsaplan/issues/313)) ([13cff40](https://github.com/croffasia/itsaplan/commit/13cff40f11a8e0837e3d163f4c9e538bc120fbe0))
* **web:** judge a click that follows no press on its own target ([#300](https://github.com/croffasia/itsaplan/issues/300)) ([94b5f77](https://github.com/croffasia/itsaplan/commit/94b5f7712ed8cd46f909992bcaf0aa69fdc3a856))
* **web:** keep note links readable in dark mode ([#290](https://github.com/croffasia/itsaplan/issues/290)) ([7f4bf19](https://github.com/croffasia/itsaplan/commit/7f4bf198242c4ecf9031fcfc8815e8e027cebbfa))
* **web:** keep the board scrollable while the issue detail panel is open ([#288](https://github.com/croffasia/itsaplan/issues/288)) ([1ebac8a](https://github.com/croffasia/itsaplan/commit/1ebac8a6e0240112d51c05a12232821fd8cb5ed7))
* **web:** open the issue a click asks for instead of closing the panel ([#301](https://github.com/croffasia/itsaplan/issues/301)) ([c4b5b61](https://github.com/croffasia/itsaplan/commit/c4b5b6125230d1138486013ab862006f774f58b9))
* **web:** open the issue every card and row click asks for ([#309](https://github.com/croffasia/itsaplan/issues/309)) ([6f0647d](https://github.com/croffasia/itsaplan/commit/6f0647dfdddf8f75fa90f78aeeb115503986a781))
* **web:** stop a description saving itself when nobody edited it ([#295](https://github.com/croffasia/itsaplan/issues/295)) ([52c16e5](https://github.com/croffasia/itsaplan/commit/52c16e59c34800e71fd67cf14e6a421a2bfdd064))


### Documentation

* scope initiatives to a project in the feature list ([#292](https://github.com/croffasia/itsaplan/issues/292)) ([ca95f4c](https://github.com/croffasia/itsaplan/commit/ca95f4ce3b976f633ddc0a5414c6180d857594c9))


### Build

* **web:** stop next dev from writing into apps/web/AGENTS.md ([#293](https://github.com/croffasia/itsaplan/issues/293)) ([593b532](https://github.com/croffasia/itsaplan/commit/593b532f012f359164b3ce8e8427a851fcf6105f))

## [0.16.0](https://github.com/croffasia/itsaplan/compare/v0.15.0...v0.16.0) (2026-08-31)


### Features

* add email provider test ([#260](https://github.com/croffasia/itsaplan/issues/260)) ([296158b](https://github.com/croffasia/itsaplan/commit/296158b8962e24338eb0fa6b73c080ba6fc08a2a))
* add generic OIDC sign-in, SCIM 2.0 provisioning, and a password-auth switch ([#250](https://github.com/croffasia/itsaplan/issues/250)) ([c21728d](https://github.com/croffasia/itsaplan/commit/c21728d400fca1965ae65e048d49408b928e15a3))
* add Helm chart for Kubernetes deployments ([#268](https://github.com/croffasia/itsaplan/issues/268)) ([039b719](https://github.com/croffasia/itsaplan/commit/039b719cf9bcfff14c469bbfceeda823f037dfad))
* add native Git connections and development status ([#259](https://github.com/croffasia/itsaplan/issues/259)) ([f3770ec](https://github.com/croffasia/itsaplan/commit/f3770ec51d1aa02396bee7e059181e5eac8272d7))
* **agent-tools:** add Gitea tools for AI agents ([#225](https://github.com/croffasia/itsaplan/issues/225)) ([8e1afbf](https://github.com/croffasia/itsaplan/commit/8e1afbf3d837066529beb1d07c966c7d1c1b9053))
* **api:** expose checklist routes as MCP tools ([#229](https://github.com/croffasia/itsaplan/issues/229)) ([c2317f7](https://github.com/croffasia/itsaplan/commit/c2317f7dfc7527af31e225b1fbac53026796cf37))
* **api:** pass the project description to agents and cap it at 2000 characters ([#244](https://github.com/croffasia/itsaplan/issues/244)) ([7035ffc](https://github.com/croffasia/itsaplan/commit/7035ffca78d040917e57bb0fdde5ca977ce7d3c7))
* attach PDF, markdown, and text files in the agent chat ([#243](https://github.com/croffasia/itsaplan/issues/243)) ([0b6dca2](https://github.com/croffasia/itsaplan/commit/0b6dca2149e99e350e58a190865cd03d483af857))
* **god:** instance setting mcpEnabled as enabled by default ([#227](https://github.com/croffasia/itsaplan/issues/227)) ([7d680ae](https://github.com/croffasia/itsaplan/commit/7d680aeea22607e017ad39ade9ce55c94f7573dc))
* import issues from files via agent chat ([#228](https://github.com/croffasia/itsaplan/issues/228)) ([4efbdf1](https://github.com/croffasia/itsaplan/commit/4efbdf16b243ef292db64ced497ad99011a70fca))
* mark issue import rows that will be skipped and review every row ([#245](https://github.com/croffasia/itsaplan/issues/245)) ([6bd61af](https://github.com/croffasia/itsaplan/commit/6bd61af4cde36ea18006b9c6f161f3e581cc960f))
* search the agent chat history and star conversations ([#248](https://github.com/croffasia/itsaplan/issues/248)) ([6334a9c](https://github.com/croffasia/itsaplan/commit/6334a9c345f4f7c5b3b2cf240786a332e4d7ac83))
* send project invitation emails ([#261](https://github.com/croffasia/itsaplan/issues/261)) ([f47c94f](https://github.com/croffasia/itsaplan/commit/f47c94f45035cf31fc04b1af6aae7d7d7fcb07af))
* show the context size of agent chats and runs ([#241](https://github.com/croffasia/itsaplan/issues/241)) ([80694ba](https://github.com/croffasia/itsaplan/commit/80694baf8cb3f98b20fee0ef9ceb680c36e418e4))


### Improvements

* **web:** show clickable parent key on subtask cards and rows ([#231](https://github.com/croffasia/itsaplan/issues/231)) ([06b50e4](https://github.com/croffasia/itsaplan/commit/06b50e4fd5b1065f32c577d3769475ab59afe7b3))


### Bug Fixes

* **auth:** preserve a usable sign-in method ([#263](https://github.com/croffasia/itsaplan/issues/263)) ([8e2adba](https://github.com/croffasia/itsaplan/commit/8e2adba2b5f6cb3fe32fedfb8011b78fe5cc1551))
* exclude the Helm chart from Prettier ([#269](https://github.com/croffasia/itsaplan/issues/269)) ([841b9ce](https://github.com/croffasia/itsaplan/commit/841b9cedd34150301ac9538c458ad487950a7433))
* **scim:** apply group writes atomically ([#264](https://github.com/croffasia/itsaplan/issues/264)) ([54e8bdf](https://github.com/croffasia/itsaplan/commit/54e8bdfc470254df6e5d7c5d59949752dfbce778))
* **web:** avoid duplicate Tiptap link extension ([#262](https://github.com/croffasia/itsaplan/issues/262)) ([87fbf97](https://github.com/croffasia/itsaplan/commit/87fbf976c46fac881500104fb2809d3f1cf4475a))
* **web:** generate uuids without crypto.randomUUID over plain http ([#160](https://github.com/croffasia/itsaplan/issues/160)) ([0a255be](https://github.com/croffasia/itsaplan/commit/0a255bea76121724b9f2e1502baa420bd7113095))
* **web:** hide the chat history for an agent that keeps no memory ([#242](https://github.com/croffasia/itsaplan/issues/242)) ([d4a913d](https://github.com/croffasia/itsaplan/commit/d4a913d801af61bde813b36bcf85c6b1fe6a0399))
* **web:** keep relative timestamps current ([#254](https://github.com/croffasia/itsaplan/issues/254)) ([e30fac0](https://github.com/croffasia/itsaplan/commit/e30fac07d6e9cb9569acee3eec96c063ddf83dde))
* **web:** preserve activated row during history scroll restoration ([#252](https://github.com/croffasia/itsaplan/issues/252)) ([64bb58d](https://github.com/croffasia/itsaplan/commit/64bb58d74db28b745280a414b230de835f154b14))
* **web:** restore issue scroll position on browser history ([#247](https://github.com/croffasia/itsaplan/issues/247)) ([b82167a](https://github.com/croffasia/itsaplan/commit/b82167af6b390cce49fda193fa52cfb4fa58702f))
* **web:** stack dashboard widgets into two columns on narrow screens ([#232](https://github.com/croffasia/itsaplan/issues/232)) ([5932db4](https://github.com/croffasia/itsaplan/commit/5932db4ae4b055f9b1f9c25082a85061bcb0fe26))
* **web:** translate and tighten the god general settings strings ([#238](https://github.com/croffasia/itsaplan/issues/238)) ([70465b5](https://github.com/croffasia/itsaplan/commit/70465b54d826d72820ece9b2f3042b9c316e4790))


### Documentation

* rework the readme intro, features, and support sections ([#240](https://github.com/croffasia/itsaplan/issues/240)) ([a14a940](https://github.com/croffasia/itsaplan/commit/a14a940cee218d678e56150f2c13a6173f602446))
* run the Railway template from the published images ([#221](https://github.com/croffasia/itsaplan/issues/221)) ([5f19963](https://github.com/croffasia/itsaplan/commit/5f19963157260db4634999c253ac15d19dd5d6a7))


### Build

* **deps:** bump bun to 1.4.0 and node to 24-alpine ([#239](https://github.com/croffasia/itsaplan/issues/239)) ([38891c9](https://github.com/croffasia/itsaplan/commit/38891c90f8b6f0cf3dfd3e6b5a42bbc3155cb774))


### Chores

* **runner:** bump version to 0.5.0 ([#249](https://github.com/croffasia/itsaplan/issues/249)) ([184c4c1](https://github.com/croffasia/itsaplan/commit/184c4c13f446837caf01fa7fc107e80f45b404d0))

## [0.15.0](https://github.com/croffasia/itsaplan/compare/v0.14.0...v0.15.0) (2026-08-24)


### Features

* add story point and time estimates to issues ([#214](https://github.com/croffasia/itsaplan/issues/214)) ([3795e10](https://github.com/croffasia/itsaplan/commit/3795e10eb4d72bbc0c4a1b6499faf52088b6f11e))
* finish a cycle early and start the next one today ([#212](https://github.com/croffasia/itsaplan/issues/212)) ([3863a1c](https://github.com/croffasia/itsaplan/commit/3863a1c009a2cf5c26d412814c2933c7cc977961))
* log the time spent on an issue ([#216](https://github.com/croffasia/itsaplan/issues/216)) ([71d9cc7](https://github.com/croffasia/itsaplan/commit/71d9cc79f6a09ccd03d922e5a5718fdf71ac6dab))
* publish release images to GHCR and run deploys from them ([#220](https://github.com/croffasia/itsaplan/issues/220)) ([fad6d0f](https://github.com/croffasia/itsaplan/commit/fad6d0f8750c04e714cd401da5d39ea4b5eac08c))
* show the cycle history of an issue ([#211](https://github.com/croffasia/itsaplan/issues/211)) ([54594f5](https://github.com/croffasia/itsaplan/commit/54594f51f05a3e8f2156d80606ab57f83bcfa578))


### Improvements

* record the status history in its own table ([#219](https://github.com/croffasia/itsaplan/issues/219)) ([b56adbe](https://github.com/croffasia/itsaplan/commit/b56adbee131122c7ba96cb0e5d9cab2e6f13f3a4))
* **web:** clean up the shared view header ([#209](https://github.com/croffasia/itsaplan/issues/209)) ([2d215e7](https://github.com/croffasia/itsaplan/commit/2d215e78f05d138a2fa374d50e545b1230fa1a4d))
* **web:** group the issue properties into foldable blocks ([#215](https://github.com/croffasia/itsaplan/issues/215)) ([661af03](https://github.com/croffasia/itsaplan/commit/661af03348e92e81a8cac972ee8e7dbb084c9470))


### Refactoring

* move activity log entries to a JSON payload ([#213](https://github.com/croffasia/itsaplan/issues/213)) ([1feedf0](https://github.com/croffasia/itsaplan/commit/1feedf0f9d92be809204a138a2ca2132946efae5))


### Documentation

* add a paid priority feature section to README ([#218](https://github.com/croffasia/itsaplan/issues/218)) ([a97781a](https://github.com/croffasia/itsaplan/commit/a97781a7481a7470b3deaba4d49c5f28be7e329b))
* add Product Hunt strip to README ([#217](https://github.com/croffasia/itsaplan/issues/217)) ([c9430c2](https://github.com/croffasia/itsaplan/commit/c9430c257b5a9ac3b9ad81cda87fec33f25cf34a))

## [0.14.0](https://github.com/croffasia/itsaplan/compare/v0.13.0...v0.14.0) (2026-08-23)


### Features

* rework the agent chat as a right side panel with session tabs ([#204](https://github.com/croffasia/itsaplan/issues/204)) ([e1f68be](https://github.com/croffasia/itsaplan/commit/e1f68be54f40507c073d77ee7d0b6005dfcf894c))
* stop a running agent reply from the chat ([#202](https://github.com/croffasia/itsaplan/issues/202)) ([79ae3d5](https://github.com/croffasia/itsaplan/commit/79ae3d5b9fd496885ebdd7b67559e5045c492fb0))
* **web:** highlight code in agent tool output ([#199](https://github.com/croffasia/itsaplan/issues/199)) ([e43ecbd](https://github.com/croffasia/itsaplan/commit/e43ecbdfab10e54d591e4fda71c23eb6727c9f65))
* **web:** pin one column on the board layout ([#203](https://github.com/croffasia/itsaplan/issues/203)) ([23aebe1](https://github.com/croffasia/itsaplan/commit/23aebe1de7ed62a57c3b712275ee94a33035fc0f))
* **web:** queue messages typed while an agent is answering ([#200](https://github.com/croffasia/itsaplan/issues/200)) ([b480ae9](https://github.com/croffasia/itsaplan/commit/b480ae9e222949dc22f2469fe815d40459bbe4d8))


### Improvements

* **web:** use shadcn tooltips for control labels ([#207](https://github.com/croffasia/itsaplan/issues/207)) ([2fa0ea8](https://github.com/croffasia/itsaplan/commit/2fa0ea81db9d8f7f6e5223dd00fd4d0b6e2086b7))


### Bug Fixes

* draw a chart the model wrapped loosely ([#208](https://github.com/croffasia/itsaplan/issues/208)) ([104209b](https://github.com/croffasia/itsaplan/commit/104209b71f1a30d6a7eb6ed9da91df0453bf3452))
* **web:** keep the full-page top bar visible while scrolling ([#205](https://github.com/croffasia/itsaplan/issues/205)) ([43d9cfe](https://github.com/croffasia/itsaplan/commit/43d9cfe93136e98aab194dab0aadd9b3efaf0a21))


### Refactoring

* **api:** move every remaining feature to the modules/ layout ([#197](https://github.com/croffasia/itsaplan/issues/197)) ([bf46c5b](https://github.com/croffasia/itsaplan/commit/bf46c5b9c62e3716c163f95672cb4730bcc0a59f))


### Chores

* **runner:** release 0.4.0 ([#206](https://github.com/croffasia/itsaplan/issues/206)) ([86ba5fd](https://github.com/croffasia/itsaplan/commit/86ba5fd9c72dc7a0bf12ea03ac87f621192efd31))

## [0.13.0](https://github.com/croffasia/itsaplan/compare/v0.12.0...v0.13.0) (2026-08-22)


### Features

* accept pull request webhooks from GitLab, Gitea, Forgejo, and Bitbucket ([#188](https://github.com/croffasia/itsaplan/issues/188)) ([682f301](https://github.com/croffasia/itsaplan/commit/682f30156eef41e1dca51b953b41c75cd7fbfb29))
* add a member custom field that can trigger an agent ([#191](https://github.com/croffasia/itsaplan/issues/191)) ([ef788e6](https://github.com/croffasia/itsaplan/commit/ef788e63458eccaa04141d6522d46f6f195039c0))
* add an Antigravity preset and resume Copilot sessions ([#195](https://github.com/croffasia/itsaplan/issues/195)) ([eb6b00c](https://github.com/croffasia/itsaplan/commit/eb6b00c0733e79d14e5a6e4a700d86c4719b1837))
* **agent-tools:** add Notion integration with page and comment tools ([#181](https://github.com/croffasia/itsaplan/issues/181)) ([566fb7c](https://github.com/croffasia/itsaplan/commit/566fb7c9616f6e8e5ce6283eae9cba078746a5ce))
* auto-assign issues entering a state to a chosen member ([#183](https://github.com/croffasia/itsaplan/issues/183)) ([6f34ead](https://github.com/croffasia/itsaplan/commit/6f34ead936bbf4265e3a9c9b66d836ff96525c60))
* let agents draw charts in the chat ([#187](https://github.com/croffasia/itsaplan/issues/187)) ([a9df467](https://github.com/croffasia/itsaplan/commit/a9df467c6d0f998cffa45bba64bc4fb949b43645))
* **runner:** serve several agents from one runner ([#193](https://github.com/croffasia/itsaplan/issues/193)) ([0b969ee](https://github.com/croffasia/itsaplan/commit/0b969ee5e4a4fe0b7a2aeb4daac4254b6950a0ef))


### Improvements

* **web:** select several tools at once when adding tools ([#186](https://github.com/croffasia/itsaplan/issues/186)) ([5f95ca1](https://github.com/croffasia/itsaplan/commit/5f95ca1c9951c9cdb391da134387421fd1771b07))
* **web:** submit the new issue dialog with Enter ([#189](https://github.com/croffasia/itsaplan/issues/189)) ([806b5bb](https://github.com/croffasia/itsaplan/commit/806b5bb84d36271fbf4787b06f90908e99f795cd))
* **worker:** widen the daily telemetry snapshot ([#190](https://github.com/croffasia/itsaplan/issues/190)) ([afde4bb](https://github.com/croffasia/itsaplan/commit/afde4bb281d0cfefdccb5db76ee6129c6a1d6700))


### Bug Fixes

* **web:** apply link and subtask display settings on initiative and cycle boards ([#196](https://github.com/croffasia/itsaplan/issues/196)) ([e264ed0](https://github.com/croffasia/itsaplan/commit/e264ed093b5cc0d912a370fc3dc8b8b4f6bba1ab))
* **web:** open links in agent chat in a new tab ([#184](https://github.com/croffasia/itsaplan/issues/184)) ([02fb622](https://github.com/croffasia/itsaplan/commit/02fb62264eb196cb399c19421e47a50a497e9015))
* **web:** sign out and redirect to login on an expired session ([#185](https://github.com/croffasia/itsaplan/issues/185)) ([5a4c989](https://github.com/croffasia/itsaplan/commit/5a4c9893edecb9d8fdbdc17f45d2f87e6444a811))


### Documentation

* refresh the readme feature list ([#192](https://github.com/croffasia/itsaplan/issues/192)) ([73dc94e](https://github.com/croffasia/itsaplan/commit/73dc94e0ad1ad7a7314cfb9442a5926bb8024a5c))

## [0.12.0](https://github.com/croffasia/itsaplan/compare/v0.11.0...v0.12.0) (2026-08-20)


### Features

* add usernames and let sign-in accept one ([#179](https://github.com/croffasia/itsaplan/issues/179)) ([7784ae1](https://github.com/croffasia/itsaplan/commit/7784ae1fffe7316bd4f0049a2a4fe1db4c67a47f))
* log on the issue when an agent picks up its run and when it ends ([#169](https://github.com/croffasia/itsaplan/issues/169)) ([046cc49](https://github.com/croffasia/itsaplan/commit/046cc4947caf4bfa13fb3327488b0390fd1abe04))
* mention people and agents by [@username](https://github.com/username) ([#180](https://github.com/croffasia/itsaplan/issues/180)) ([e0e8be6](https://github.com/croffasia/itsaplan/commit/e0e8be635bb1a4407afd4aefa0eb552a8d3b747b))
* reply to comments in an issue thread ([#177](https://github.com/croffasia/itsaplan/issues/177)) ([20eccc5](https://github.com/croffasia/itsaplan/commit/20eccc54ab6f25f78e184454f6a8779f29c7499f))
* **web:** tables in markdown ([#166](https://github.com/croffasia/itsaplan/issues/166)) ([391efdc](https://github.com/croffasia/itsaplan/commit/391efdcfdab40bb2ffb084ee66ec0e007f0d1983))
* **web:** write agent instructions in the markdown editor ([#164](https://github.com/croffasia/itsaplan/issues/164)) ([dbb5f13](https://github.com/croffasia/itsaplan/commit/dbb5f1398c8c7c0a66af5e341ceb33c42568c64c))


### Improvements

* rework the agent create and edit form ([#171](https://github.com/croffasia/itsaplan/issues/171)) ([308b046](https://github.com/croffasia/itsaplan/commit/308b046236f570d374bdeabe7fd09f88eea72139))
* **web:** group people and AI agents in the members list ([#172](https://github.com/croffasia/itsaplan/issues/172)) ([13344e6](https://github.com/croffasia/itsaplan/commit/13344e6f49e2ce6441c781a939613aee616bdb6a))
* **web:** keep issue properties inside their width and make the sidebar resizable ([#178](https://github.com/croffasia/itsaplan/issues/178)) ([ac3a65f](https://github.com/croffasia/itsaplan/commit/ac3a65f9422ac96e6b3f086cd824b6e77ceede46))
* **web:** manage an external agent's API key in its form ([#168](https://github.com/croffasia/itsaplan/issues/168)) ([4610626](https://github.com/croffasia/itsaplan/commit/4610626658e2408026a0918a4731c84b8d826c4a))
* **web:** show the last comment as a bubble while the feed is off screen ([#174](https://github.com/croffasia/itsaplan/issues/174)) ([2f570fa](https://github.com/croffasia/itsaplan/commit/2f570fa499ac901116aee7e86907ec3cc954651d))


### Bug Fixes

* keep the dashboards page working when a stored layout is not a widget list ([#173](https://github.com/croffasia/itsaplan/issues/173)) ([1f25b67](https://github.com/croffasia/itsaplan/commit/1f25b675a1a4c4240a4cf8f2aa0b1664444a11ca))


### Refactoring

* **api:** restructure the api into feature modules (part 2) ([#167](https://github.com/croffasia/itsaplan/issues/167)) ([63d2f9c](https://github.com/croffasia/itsaplan/commit/63d2f9caed4fc05633a73080bf721b027b818398))


### Documentation

* make the individual the copyright holder and the Project Owner ([#175](https://github.com/croffasia/itsaplan/issues/175)) ([8cce23f](https://github.com/croffasia/itsaplan/commit/8cce23ffcb1a7659a53c557803ff7b9657839d2d))


### Chores

* **runner:** release 0.2.1 ([#176](https://github.com/croffasia/itsaplan/issues/176)) ([d3adf83](https://github.com/croffasia/itsaplan/commit/d3adf83cedbafbc2d9ce6d77d6a2fc4d91cc8024))

## [0.11.0](https://github.com/croffasia/itsaplan/compare/v0.10.1...v0.11.0) (2026-08-18)


### Features

* add Arabic language support with RTL layout ([#150](https://github.com/croffasia/itsaplan/issues/150)) ([6a4bec3](https://github.com/croffasia/itsaplan/commit/6a4bec32eda4bde574a1bb965c64411e834bab46))
* chat with an external agent ([#163](https://github.com/croffasia/itsaplan/issues/163)) ([327f939](https://github.com/croffasia/itsaplan/commit/327f939edc7c10be275d4d8d43572ecf9048ea9a))
* end pending runs of an agent schedule ([#157](https://github.com/croffasia/itsaplan/issues/157)) ([cc0469c](https://github.com/croffasia/itsaplan/commit/cc0469c8969fc79d494e5a90ccb5009dcc565be7))
* **web:** prefill new issue from the active view filters ([#156](https://github.com/croffasia/itsaplan/issues/156)) ([f4bb080](https://github.com/croffasia/itsaplan/commit/f4bb08037b49f19ba06791d9628a12b663d358b6))


### Bug Fixes

* **web:** mirror the issue detail sidebar and header for right-to-left ([#155](https://github.com/croffasia/itsaplan/issues/155)) ([ddaad03](https://github.com/croffasia/itsaplan/commit/ddaad0311b2409c8663a6fab7184ef24159c9518))


### Documentation

* add the Railway deploy guide and button ([#153](https://github.com/croffasia/itsaplan/issues/153)) ([208935f](https://github.com/croffasia/itsaplan/commit/208935f929b7d7a96e4834bc6aadf80e787390c3))
* **api:** describe the system and internal endpoints in the OpenAPI docs ([#158](https://github.com/croffasia/itsaplan/issues/158)) ([685ae6a](https://github.com/croffasia/itsaplan/commit/685ae6a7f8d6c58ec839d70f4b4b6e076b0ac487))

## [0.10.1](https://github.com/croffasia/itsaplan/compare/v0.10.0...v0.10.1) (2026-08-14)


### Bug Fixes

* support deploying outside the compose stack ([#151](https://github.com/croffasia/itsaplan/issues/151)) ([6245e8d](https://github.com/croffasia/itsaplan/commit/6245e8d48820d44afaef0b75deb24f48ec6f7454))

## [0.10.0](https://github.com/croffasia/itsaplan/compare/v0.9.0...v0.10.0) (2026-08-14)


### Features

* add datetime custom fields and calendar placement by date fields ([#139](https://github.com/croffasia/itsaplan/issues/139)) ([0f0eb72](https://github.com/croffasia/itsaplan/commit/0f0eb7206c91d10b06d7405223d941e664ea4e50))
* add per-user favorites for saved views ([#132](https://github.com/croffasia/itsaplan/issues/132)) ([ec1827f](https://github.com/croffasia/itsaplan/commit/ec1827f0c51ceaa529d08631b5af101a9ccd3fb2))
* add WIP limits to board columns ([#146](https://github.com/croffasia/itsaplan/issues/146)) ([3f5cb37](https://github.com/croffasia/itsaplan/commit/3f5cb37b80521195c49db933fcf64b5c0ddc5a1c))
* filter issues by cycle and initiative ([#140](https://github.com/croffasia/itsaplan/issues/140)) ([a4d574d](https://github.com/croffasia/itsaplan/commit/a4d574d34e1c3504281facda5e23504e08f5b5a4))
* run external agents on your own machine ([#147](https://github.com/croffasia/itsaplan/issues/147)) ([b86eda5](https://github.com/croffasia/itsaplan/commit/b86eda51888267298a2f64364bb98200cd4d2366))
* **web:** add a second grouping level to the timeline ([#137](https://github.com/croffasia/itsaplan/issues/137)) ([353af73](https://github.com/croffasia/itsaplan/commit/353af732259ef87abeedeb8b8b2edf3e85fe4996))
* **web:** add H1 and H2 buttons to the description editor menu ([#143](https://github.com/croffasia/itsaplan/issues/143)) ([58d304c](https://github.com/croffasia/itsaplan/commit/58d304c52d979e18543b4d9a700627535a4fec72))
* **web:** add Russian (ru) UI translations ([#131](https://github.com/croffasia/itsaplan/issues/131)) ([e31175b](https://github.com/croffasia/itsaplan/commit/e31175bee905f50cd54da41dd81cf332eb6c1612))
* **web:** add Simplified Chinese (zh-CN) UI translations ([#130](https://github.com/croffasia/itsaplan/issues/130)) ([d3e54d1](https://github.com/croffasia/itsaplan/commit/d3e54d143b8c954e77ad717dc56b2dcb8e6b2521))
* **web:** drag timeline rows between groups and reorder them ([#141](https://github.com/croffasia/itsaplan/issues/141)) ([3d31551](https://github.com/croffasia/itsaplan/commit/3d315512a5b2614d8f0b80f14b53bebdcfd5bbb7))


### Improvements

* order cycle and initiative groups by status ([#136](https://github.com/croffasia/itsaplan/issues/136)) ([6c6bd08](https://github.com/croffasia/itsaplan/commit/6c6bd087f79b950d11165b8c949a60e75453e035))


### Bug Fixes

* select the default language from the user's locale ([#144](https://github.com/croffasia/itsaplan/issues/144)) ([a337192](https://github.com/croffasia/itsaplan/commit/a337192e43152b99dd4c58ee3d60d40d9330266b))
* **web:** center integration name vertically in the credentials list ([#142](https://github.com/croffasia/itsaplan/issues/142)) ([afe908b](https://github.com/croffasia/itsaplan/commit/afe908b3b94b43f78f068466f9cdcb3ac973786d))
* **web:** localize dates to the interface language ([#133](https://github.com/croffasia/itsaplan/issues/133)) ([74ad1d0](https://github.com/croffasia/itsaplan/commit/74ad1d007fb003c20cedf227fe955119e4674d00))


### Refactoring

* **api:** drop the server-side cache of the update check ([#128](https://github.com/croffasia/itsaplan/issues/128)) ([009ffc8](https://github.com/croffasia/itsaplan/commit/009ffc84f93023a4ca12e8a1e8c1eb6120a73cd0))
* **api:** restructure the api into feature modules (part 1) ([#138](https://github.com/croffasia/itsaplan/issues/138)) ([4aff469](https://github.com/croffasia/itsaplan/commit/4aff469e1ac0dca0d274f4f74b3548a2a882a059))


### Build

* **web:** lint translation files for missing keys across locales ([#148](https://github.com/croffasia/itsaplan/issues/148)) ([817645d](https://github.com/croffasia/itsaplan/commit/817645d2ee2e7f893d8c867150665414868830c4))


### CI

* show chore and test commits in the changelog ([#135](https://github.com/croffasia/itsaplan/issues/135)) ([a33936a](https://github.com/croffasia/itsaplan/commit/a33936a4384a9abd1b2affe56c0698946743cd6b))


### Chores

* update dependencies across the workspace ([#134](https://github.com/croffasia/itsaplan/issues/134)) ([eafba30](https://github.com/croffasia/itsaplan/commit/eafba308481f74c688cddec72b9dc297e82a87d7))
* **web:** let prettier ignore the generated next-env.d.ts ([#149](https://github.com/croffasia/itsaplan/issues/149)) ([22acf61](https://github.com/croffasia/itsaplan/commit/22acf61a49231003e1db3f94dfe405969d10fd7c))

## [0.9.0](https://github.com/croffasia/itsaplan/compare/v0.8.0...v0.9.0) (2026-08-12)


### Features

* close issues from merged GitHub pull requests ([#120](https://github.com/croffasia/itsaplan/issues/120)) ([48f4d0e](https://github.com/croffasia/itsaplan/commit/48f4d0eeee5c311ab2f26fa19ee46f74255aac6b))
* single revision engine behind live refresh ([#119](https://github.com/croffasia/itsaplan/issues/119)) ([51eb888](https://github.com/croffasia/itsaplan/commit/51eb888c3d7d97608506a3584bb22e3378667d31))
* **web:** localize UI with en/uk support ([#123](https://github.com/croffasia/itsaplan/issues/123)) ([bf3beaf](https://github.com/croffasia/itsaplan/commit/bf3beaffd659326affcdaf8e89ef5b77db147c3f))
* **web:** move the whole selection when a selected card is dragged ([#112](https://github.com/croffasia/itsaplan/issues/112)) ([46b388b](https://github.com/croffasia/itsaplan/commit/46b388b2327bca2462b24c0e444e0a490fc9c425))
* **web:** resizable table columns persisted per view scope ([#116](https://github.com/croffasia/itsaplan/issues/116)) ([0f11119](https://github.com/croffasia/itsaplan/commit/0f111199af288e98c65d4c8acc806afc8b69a9d4))


### Improvements

* **web:** add loading skeletons across the app ([#118](https://github.com/croffasia/itsaplan/issues/118)) ([ec90f0d](https://github.com/croffasia/itsaplan/commit/ec90f0dd06482e256e4c40d67037054508a17a29))
* **web:** split subtask display into separate cards and nested rows ([#109](https://github.com/croffasia/itsaplan/issues/109)) ([43c69fb](https://github.com/croffasia/itsaplan/commit/43c69fbc98d6ad188f9583f75f861b4acd932b29))
* **web:** switch to upstream Inter and enable disambiguating glyphs ([#107](https://github.com/croffasia/itsaplan/issues/107)) ([1648687](https://github.com/croffasia/itsaplan/commit/16486873640bc202cf7c5717aebae09c07560c53))


### Bug Fixes

* decouple issue pickers and agent forms from resource permissions ([#121](https://github.com/croffasia/itsaplan/issues/121)) ([bddbea5](https://github.com/croffasia/itsaplan/commit/bddbea5d1cf6dee8de49a060940bb77700fbc3e8))

## [0.8.0](https://github.com/croffasia/itsaplan/compare/v0.7.0...v0.8.0) (2026-08-07)


### Features

* sync subtask and parent closing, move archive into workflow configuration ([#103](https://github.com/croffasia/itsaplan/issues/103)) ([e93fc89](https://github.com/croffasia/itsaplan/commit/e93fc89730e63d7751faebea54ea5965e9561f50))
* toggle issue stats, checklists and subtasks per project ([#105](https://github.com/croffasia/itsaplan/issues/105)) ([bb7fcbf](https://github.com/croffasia/itsaplan/commit/bb7fcbfbfc5a2a8a28ad7cb28afec155a0b328cb))
* **web:** add kanban column surface and rebalance dark theme ([#104](https://github.com/croffasia/itsaplan/issues/104)) ([ef56f0d](https://github.com/croffasia/itsaplan/commit/ef56f0d2742444ef612b4b3799d723d592ef3ca4))
* **web:** paste files into an issue without focusing the editor ([#102](https://github.com/croffasia/itsaplan/issues/102)) ([f98b157](https://github.com/croffasia/itsaplan/commit/f98b157bdfb9b9163e07be10f5463a5afdf381bf))


### Bug Fixes

* **web:** show parent in subtask breadcrumb, close panel on navigation ([#101](https://github.com/croffasia/itsaplan/issues/101)) ([0f0a6f6](https://github.com/croffasia/itsaplan/commit/0f0a6f66bf1da275a1756a445f6d29cf6d274cad))


### CI

* define version bump rules and add the improvement commit type ([#106](https://github.com/croffasia/itsaplan/issues/106)) ([a49c8ef](https://github.com/croffasia/itsaplan/commit/a49c8ef3b11919ae6b902f962f98d51cf8eb63ca))
* stop the CLA action locking the release pull request ([#99](https://github.com/croffasia/itsaplan/issues/99)) ([cc29b8f](https://github.com/croffasia/itsaplan/commit/cc29b8f5ea7819fb4bfa5cc21c659a03088f70d3))

## [0.7.0](https://github.com/croffasia/itsaplan/compare/v0.6.0...v0.7.0) (2026-08-06)


### Features

* add an extended mode to issue and board sharing ([#97](https://github.com/croffasia/itsaplan/issues/97)) ([807718e](https://github.com/croffasia/itsaplan/commit/807718e87d3b68425e67aef2f57daa169ec26e96))
* add checklists to board cards ([#96](https://github.com/croffasia/itsaplan/issues/96)) ([4fc44c9](https://github.com/croffasia/itsaplan/commit/4fc44c9dbe89e092eac60b54173f69cec9233cbf))
* add cycles (sprints) ([#98](https://github.com/croffasia/itsaplan/issues/98)) ([82d2b78](https://github.com/croffasia/itsaplan/commit/82d2b7847b40599d8c74fc2f449dea28df349df6))
* name both states in a status-change notification ([#89](https://github.com/croffasia/itsaplan/issues/89)) ([26b8cbf](https://github.com/croffasia/itsaplan/commit/26b8cbf5fd96428c42c98c3e0c0e347e2a661fe4))
* **web:** color priority icons by priority and name them in the table ([#93](https://github.com/croffasia/itsaplan/issues/93)) ([7e13c13](https://github.com/croffasia/itsaplan/commit/7e13c139f13c867cd84d02f5fc0f858397257801))
* **web:** create a linked issue from the links panel and mark blocked ones ([#92](https://github.com/croffasia/itsaplan/issues/92)) ([77ecfb1](https://github.com/croffasia/itsaplan/commit/77ecfb1f1673f7f533ccbca4ed4fc3f0b44d5082))


### Bug Fixes

* **web:** fit the header, initiatives and inbox on a mobile screen ([#90](https://github.com/croffasia/itsaplan/issues/90)) ([fecce5f](https://github.com/croffasia/itsaplan/commit/fecce5ff1af7cc66b48dba7a2670635a857a422f))
* **web:** give the kanban add button the same gap as the cards ([#87](https://github.com/croffasia/itsaplan/issues/87)) ([ca0984d](https://github.com/croffasia/itsaplan/commit/ca0984d980c85878c275741710786c3dd734781c))
* **web:** increase the markdown line height and block spacing ([#91](https://github.com/croffasia/itsaplan/issues/91)) ([651fd09](https://github.com/croffasia/itsaplan/commit/651fd09469a0a4271a0228e9db82e3b4542f7eca))
* **web:** reach every new issue body section from a dropdown ([#85](https://github.com/croffasia/itsaplan/issues/85)) ([1d13b6d](https://github.com/croffasia/itsaplan/commit/1d13b6dbb8e96f592417a580cbeb20ae7b02a828))
* **web:** reorder the issue properties rows ([#88](https://github.com/croffasia/itsaplan/issues/88)) ([7a5f8fb](https://github.com/croffasia/itsaplan/commit/7a5f8fb3bcfe5d81c26ecc291598625ea23ba89b))
* **web:** tighten the MCP server page copy and layout ([#95](https://github.com/croffasia/itsaplan/issues/95)) ([c861a41](https://github.com/croffasia/itsaplan/commit/c861a410afca6a4a816e3ea6b2857346117fd58d))


### CI

* move the release branch in its own job ([#84](https://github.com/croffasia/itsaplan/issues/84)) ([ccef872](https://github.com/croffasia/itsaplan/commit/ccef8723f0878cf9d81e2b2a8d55c682ebba90c4))

## [0.6.0](https://github.com/croffasia/itsaplan/compare/v0.5.0...v0.6.0) (2026-08-03)


### Features

* add a grouped issue activity log with an account preference ([#69](https://github.com/croffasia/itsaplan/issues/69)) ([887957e](https://github.com/croffasia/itsaplan/commit/887957e59aa35939723a1cbb2910629a7c2a664b))
* annotate image attachments and rework the issue detail sections ([#79](https://github.com/croffasia/itsaplan/issues/79)) ([e614f46](https://github.com/croffasia/itsaplan/commit/e614f467484e26692c5bd35f7ca1970d796308b2))
* break an issue into subtasks ([#83](https://github.com/croffasia/itsaplan/issues/83)) ([ba3c352](https://github.com/croffasia/itsaplan/commit/ba3c352d24a263ad6ada3144505e075a7664eaff))
* link issues as blocking, related or duplicate ([#75](https://github.com/croffasia/itsaplan/issues/75)) ([7815173](https://github.com/croffasia/itsaplan/commit/7815173f99c3af0f5e19077a5dc8f680ec1850ac))
* read quick actions without the actions permission ([#80](https://github.com/croffasia/itsaplan/issues/80)) ([c1a3cbc](https://github.com/croffasia/itsaplan/commit/c1a3cbc6e8c1eb3d775858a4f04537b9420b6588))
* watch issues to get their notifications ([#78](https://github.com/croffasia/itsaplan/issues/78)) ([c64c43a](https://github.com/croffasia/itsaplan/commit/c64c43a50ddbaaf5684649e5afd566953e73778c))
* **web:** add a section rail to account preferences ([#71](https://github.com/croffasia/itsaplan/issues/71)) ([7721184](https://github.com/croffasia/itsaplan/commit/77211845cf26e80f50d6a26467fef652b015d7ca))
* **web:** rework the new issue dialog body and footer ([#76](https://github.com/croffasia/itsaplan/issues/76)) ([09497fa](https://github.com/croffasia/itsaplan/commit/09497fa65a7d5b4ce8a1bd79defebe33788cff2a))


### Bug Fixes

* **api:** source the release history from the releases feed ([#74](https://github.com/croffasia/itsaplan/issues/74)) ([62fb86e](https://github.com/croffasia/itsaplan/commit/62fb86eb5d072969b212fca0daa48ead074ac816))
* gate the archive settings section by its own permission ([#81](https://github.com/croffasia/itsaplan/issues/81)) ([09c0e90](https://github.com/croffasia/itsaplan/commit/09c0e90b881166ae00ce774a9de726832b451fa5))
* **web:** raise text contrast and set line-height tokens ([#72](https://github.com/croffasia/itsaplan/issues/72)) ([58779e4](https://github.com/croffasia/itsaplan/commit/58779e43279571ab452535719b8d12b7895cc600))
* **web:** render the issue detail read-only without work_items.edit ([#82](https://github.com/croffasia/itsaplan/issues/82)) ([913dcdd](https://github.com/croffasia/itsaplan/commit/913dcdd69afcf0b1368093912ce9fbb0f202ca15))
* **web:** restore modal body scrolling ([#70](https://github.com/croffasia/itsaplan/issues/70)) ([31d471d](https://github.com/croffasia/itsaplan/commit/31d471d89a8a7c5efce80261c9b248d72b2fc012))
* **web:** stack issue page properties below xl ([#73](https://github.com/croffasia/itsaplan/issues/73)) ([30a937a](https://github.com/croffasia/itsaplan/commit/30a937a600aa3cb37311dfaa4c19c86a25d40b90))
* **web:** wrap the issue title instead of truncating it ([#77](https://github.com/croffasia/itsaplan/issues/77)) ([bab013d](https://github.com/croffasia/itsaplan/commit/bab013ddc94bcf9534cea99dcce75f3be9e18711))


### Documentation

* split install instructions out of the readme ([#67](https://github.com/croffasia/itsaplan/issues/67)) ([16edd51](https://github.com/croffasia/itsaplan/commit/16edd51badf62e4d8e8124f4df863b9d724e92a9))


### CI

* fetch full history before moving the release branch ([#65](https://github.com/croffasia/itsaplan/issues/65)) ([e91bae9](https://github.com/croffasia/itsaplan/commit/e91bae9bb2553dcfb7305c13a2998f646489cc55))

## [0.5.0](https://github.com/croffasia/itsaplan/compare/v0.4.0...v0.5.0) (2026-07-30)


### Features

* **api:** expose the agent skill library over MCP ([#58](https://github.com/croffasia/itsaplan/issues/58)) ([80cf2b1](https://github.com/croffasia/itsaplan/commit/80cf2b12be5187a255603c32bb729ce52080ba0e))
* **api:** give agents the note board actions ([#48](https://github.com/croffasia/itsaplan/issues/48)) ([3b11a0d](https://github.com/croffasia/itsaplan/commit/3b11a0d59e117f3d62ee491d3f966f172cf9de90))
* **api:** manage agent schedules over MCP ([#61](https://github.com/croffasia/itsaplan/issues/61)) ([3d635ac](https://github.com/croffasia/itsaplan/commit/3d635acd332af6257dd1c6d3468f844f25a24a8a))
* **api:** manage internal agents fully over MCP ([#59](https://github.com/croffasia/itsaplan/issues/59)) ([6cb16bc](https://github.com/croffasia/itsaplan/commit/6cb16bca2af3aaf969fea193f525418d451263d2))
* gate note boards by permissions and record the board creator ([#49](https://github.com/croffasia/itsaplan/issues/49)) ([cfe5dba](https://github.com/croffasia/itsaplan/commit/cfe5dba0692da8577359d2459c9ef52018bcd7f7))
* require a signed CLA from contributors ([#64](https://github.com/croffasia/itsaplan/issues/64)) ([4b53081](https://github.com/croffasia/itsaplan/commit/4b53081e47b9ce39015f437d3915e9f3aa32fe6f))
* share a private note board with picked members ([#50](https://github.com/croffasia/itsaplan/issues/50)) ([de33870](https://github.com/croffasia/itsaplan/commit/de338700eb8e2595a4ae55553b913b4f7ed48034))
* **web:** attach files in the new issue modal ([#52](https://github.com/croffasia/itsaplan/issues/52)) ([fc3769e](https://github.com/croffasia/itsaplan/commit/fc3769ec3e4ba360c7f18f594b6ab4507b29f850))
* **web:** convert a sticky note into an issue ([#47](https://github.com/croffasia/itsaplan/issues/47)) ([2b72f54](https://github.com/croffasia/itsaplan/commit/2b72f540dd00c3c2d3d80a0db04ad70b11b9d2fd))
* **web:** expand the new issue modal to fullscreen ([#51](https://github.com/croffasia/itsaplan/issues/51)) ([6fcf05d](https://github.com/croffasia/itsaplan/commit/6fcf05dd21502c307691ec7bcb185187053f87e9))
* **web:** move AI configuration into the AI Team sidebar group ([#63](https://github.com/croffasia/itsaplan/issues/63)) ([32a1a96](https://github.com/croffasia/itsaplan/commit/32a1a9631d16e5bc91c73dee250c1fac17d336f0))
* **web:** reorder the initiative tabs and open the first non-empty one ([#56](https://github.com/croffasia/itsaplan/issues/56)) ([a333388](https://github.com/croffasia/itsaplan/commit/a333388b7208459443fdb1ccf35b76a1ec9f1af1))
* **web:** show the member in the description dialog and shorten its question ([#57](https://github.com/croffasia/itsaplan/issues/57)) ([6620673](https://github.com/croffasia/itsaplan/commit/6620673b7c1612178aa0056b4129905bb5994367))


### Bug Fixes

* add healthchecks to the deployed services ([#46](https://github.com/croffasia/itsaplan/issues/46)) ([c78694a](https://github.com/croffasia/itsaplan/commit/c78694a6c72acf7c38c285fd97c8bdf9a4a778a9))
* **api:** validate an agent's model credential belongs to the project ([#60](https://github.com/croffasia/itsaplan/issues/60)) ([446ff35](https://github.com/croffasia/itsaplan/commit/446ff359ef33a07e68d877bbaf300d964368619b))
* delete an agent schedule's runs with it ([#62](https://github.com/croffasia/itsaplan/issues/62)) ([c8d7d86](https://github.com/croffasia/itsaplan/commit/c8d7d86624a9d6b62a80acd8f997729c1ec44515))
* **web:** use the shadcn calendar in the filter bar date editor ([#53](https://github.com/croffasia/itsaplan/issues/53)) ([1b41119](https://github.com/croffasia/itsaplan/commit/1b41119c72fa8dd63a0a19fe0cb5f0e8aff6c305))


### CI

* push the release branch by its full refname ([#44](https://github.com/croffasia/itsaplan/issues/44)) ([e180e6d](https://github.com/croffasia/itsaplan/commit/e180e6d19326d8f7c31fb03c035002ccda0f3a48))

## [0.4.0](https://github.com/croffasia/itsaplan/compare/v0.3.0...v0.4.0) (2026-07-27)


### Features

* scope agent memory threads and delete them with their owner ([#42](https://github.com/croffasia/itsaplan/issues/42)) ([2857970](https://github.com/croffasia/itsaplan/commit/28579704b98b86a12c6e92081c709c749b5ec8ac))
* send an anonymous daily instance snapshot ([#35](https://github.com/croffasia/itsaplan/issues/35)) ([be68f4a](https://github.com/croffasia/itsaplan/commit/be68f4aa64d369f9cea24a6cffc8b122e4514743))
* show an issue status timeline above the activity log ([#34](https://github.com/croffasia/itsaplan/issues/34)) ([a4b6bd9](https://github.com/croffasia/itsaplan/commit/a4b6bd95147cdee870e28ed4b1e810cc08ce80cd))
* show the running version and available updates in the sidebar ([#31](https://github.com/croffasia/itsaplan/issues/31)) ([74885d3](https://github.com/croffasia/itsaplan/commit/74885d35411219a5f0ddde7abaa9ec9722ca018a))
* **web:** add code blocks, a slash menu and image picking to the issue editor ([#40](https://github.com/croffasia/itsaplan/issues/40)) ([db52b5e](https://github.com/croffasia/itsaplan/commit/db52b5e069a7f6baef436639d9e329455f03321b))


### Bug Fixes

* **api:** scope issue column and type to the issue's project ([#39](https://github.com/croffasia/itsaplan/issues/39)) ([84b82e5](https://github.com/croffasia/itsaplan/commit/84b82e52041fee1b39d883507c10f2d4a3410bcd))
* **api:** scope issue custom fields to the issue's project ([#36](https://github.com/croffasia/itsaplan/issues/36)) ([51fe6d3](https://github.com/croffasia/itsaplan/commit/51fe6d33ede5990599a76e21d8698e7b51a95d00))
* **api:** scope issue labels to the issue's project ([#38](https://github.com/croffasia/itsaplan/issues/38)) ([9ba0fe8](https://github.com/croffasia/itsaplan/commit/9ba0fe8a4871f7f5478cbf8db58fc5a3ff3c7229))
* **web:** correct the layout and figures of the issue stats ([#41](https://github.com/croffasia/itsaplan/issues/41)) ([0a03c84](https://github.com/croffasia/itsaplan/commit/0a03c84d2ef87216711b8ffc47a08e376ed80853))


### Performance

* **web:** cut the request waterfall when opening an issue ([#37](https://github.com/croffasia/itsaplan/issues/37)) ([58ca097](https://github.com/croffasia/itsaplan/commit/58ca0970a4650907797d726229bdd0ce052c4e26))


### CI

* fix release-please releases and mirror them into a release branch ([#33](https://github.com/croffasia/itsaplan/issues/33)) ([e38f319](https://github.com/croffasia/itsaplan/commit/e38f319a770aebfda9b790dccd53b5c4468aeb37))
* move the release branch push into the release workflow ([#43](https://github.com/croffasia/itsaplan/issues/43)) ([b8559da](https://github.com/croffasia/itsaplan/commit/b8559da9a8711fe9a93fa4ce58d3034ca89f416c))

## [0.3.0](https://github.com/croffasia/itsaplan/compare/v0.2.0...v0.3.0) (2026-07-25)


### Features

* add per-project toggles for initiatives, dashboards and notes ([#27](https://github.com/croffasia/itsaplan/issues/27)) ([1286517](https://github.com/croffasia/itsaplan/commit/128651712814e31bc3461c22e41a182f55fb01fb))
* **web:** add initiative submenu to issue context menu ([#29](https://github.com/croffasia/itsaplan/issues/29)) ([e63067a](https://github.com/croffasia/itsaplan/commit/e63067ab5020eb9e3806d9810eff45d4d0ae78f8))
* **web:** add shared EmptyState and rewrite empty state texts and small refactoring ([#26](https://github.com/croffasia/itsaplan/issues/26)) ([cb0ca23](https://github.com/croffasia/itsaplan/commit/cb0ca238b6f2a41fa7257a059d3be9428993a7f1))
* **web:** put initiatives list tab, page and sorting in the URL ([#30](https://github.com/croffasia/itsaplan/issues/30)) ([d6595b3](https://github.com/croffasia/itsaplan/commit/d6595b3f70b8b2d0dfdeb5a7f9c0417df3b623ef))


### Bug Fixes

* **web:** batch of UI fixes for notifications, view label, due dates and initiatives ([#24](https://github.com/croffasia/itsaplan/issues/24)) ([17fdfab](https://github.com/croffasia/itsaplan/commit/17fdfaba5d3e33f78ecbffaaf010644f180f939c))
* **web:** replace raw img tags with next/image and memoize tool catalog ([#28](https://github.com/croffasia/itsaplan/issues/28)) ([21a4fc2](https://github.com/croffasia/itsaplan/commit/21a4fc2248f3a4a716794ff618bfb88c18cd5d26))


### Documentation

* update README ([#23](https://github.com/croffasia/itsaplan/issues/23)) ([6e48308](https://github.com/croffasia/itsaplan/commit/6e4830848dd2f56835b33750fb9a871be44d5cd5))

## [0.2.0](https://github.com/croffasia/itsaplan/compare/v0.1.0...v0.2.0) (2026-07-23)


### Features

* **initiatives:** server-side search, pagination and sorting ([#20](https://github.com/croffasia/itsaplan/issues/20)) ([d2ac91d](https://github.com/croffasia/itsaplan/commit/d2ac91d1c265a3ec551b3a45989324ea94187b8e))
* **notes:** add sticky-note boards ([#18](https://github.com/croffasia/itsaplan/issues/18)) ([7fe7a4a](https://github.com/croffasia/itsaplan/commit/7fe7a4a28a5527ca06ca7791e61b4757b32943da))
* **share:** add public read-only sharing for issues and views ([#21](https://github.com/croffasia/itsaplan/issues/21)) ([e7a21c5](https://github.com/croffasia/itsaplan/commit/e7a21c5766842845382e8813020b428929762a7f))
* **web:** paste and drop images into issue text ([#17](https://github.com/croffasia/itsaplan/issues/17)) ([f80be44](https://github.com/croffasia/itsaplan/commit/f80be446a71919f887582924585440b5285ab8c4))


### Bug Fixes

* **coolify:** expose service ports instead of publishing to host ([#13](https://github.com/croffasia/itsaplan/issues/13)) ([b7cd02b](https://github.com/croffasia/itsaplan/commit/b7cd02b11f469ee201c4ae2a7d60375aa7e9b245))
* **coolify:** restore configurable host ports ([#15](https://github.com/croffasia/itsaplan/issues/15)) ([1323801](https://github.com/croffasia/itsaplan/commit/132380167776e02125769895f90ae05ed3e39c15))
* **web:** align project tickers in project switcher ([#16](https://github.com/croffasia/itsaplan/issues/16)) ([d59bd41](https://github.com/croffasia/itsaplan/commit/d59bd415480a4a038f8755f9787422f9ff88ccc0))
* **web:** allow mentioning external agents in comments ([#19](https://github.com/croffasia/itsaplan/issues/19)) ([cd460ca](https://github.com/croffasia/itsaplan/commit/cd460ca82d24d6cfa60759a58c1dcecaa2cf1f87))
* **web:** hide "Hidden columns" panel when no columns are hidden ([#22](https://github.com/croffasia/itsaplan/issues/22)) ([12ae6df](https://github.com/croffasia/itsaplan/commit/12ae6df7e5dbe76968a8102525f22a3273d0e657))

## 0.1.0 (2026-07-22)


### Features

* initial commit ([110b2a9](https://github.com/croffasia/itsaplan/commit/110b2a9386caf457b1187609491e2ea6ecb1e311))


### Bug Fixes

* **ci:** run test gate without --abort-on-container-exit ([#12](https://github.com/croffasia/itsaplan/issues/12)) ([656863f](https://github.com/croffasia/itsaplan/commit/656863f04a0818b1c85b79408d23deb25264ad6a))


### Build

* **deps:** bump actions/cache from 4 to 6 ([#5](https://github.com/croffasia/itsaplan/issues/5)) ([4db83eb](https://github.com/croffasia/itsaplan/commit/4db83ebe5ede06b65701ccff58f22fb862e08731))
* **deps:** bump actions/checkout from 5 to 7 ([#3](https://github.com/croffasia/itsaplan/issues/3)) ([671e463](https://github.com/croffasia/itsaplan/commit/671e463d0a5d63868acb8efb95bcd43f7f671b8e))
* **deps:** bump amannn/action-semantic-pull-request from 5 to 6 ([#4](https://github.com/croffasia/itsaplan/issues/4)) ([ba6ace1](https://github.com/croffasia/itsaplan/commit/ba6ace110c5f0044b2d9d61ad87b7e7c652abe7e))
* **deps:** bump github/codeql-action from 3 to 4 ([#6](https://github.com/croffasia/itsaplan/issues/6)) ([6269552](https://github.com/croffasia/itsaplan/commit/626955222a8f2f650a4d57f126233211c8cbf6bc))
* **deps:** bump googleapis/release-please-action from 4 to 5 ([#2](https://github.com/croffasia/itsaplan/issues/2)) ([5bc2238](https://github.com/croffasia/itsaplan/commit/5bc223838e7780589079840eb85559ac46e4b212))
* **deps:** bump oven/bun from 1.3.9-alpine to 1.3.14-alpine in /apps/api ([#7](https://github.com/croffasia/itsaplan/issues/7)) ([110614c](https://github.com/croffasia/itsaplan/commit/110614c924b8b1e6b5e7692387eed4d063f63ddd))
* **deps:** bump oven/bun from 1.3.9-alpine to 1.3.14-alpine in /apps/bot ([#8](https://github.com/croffasia/itsaplan/issues/8)) ([0a3579f](https://github.com/croffasia/itsaplan/commit/0a3579ffbb02830d9a8dd0c3a876f00c83735e1b))
* **deps:** bump oven/bun from 1.3.9-alpine to 1.3.14-alpine in /apps/web ([#9](https://github.com/croffasia/itsaplan/issues/9)) ([ac2119f](https://github.com/croffasia/itsaplan/commit/ac2119fd8fea5ff644f4281000a0e945c5da9328))
* **deps:** bump oven/bun from 1.3.9-alpine to 1.3.14-alpine in /apps/worker ([#10](https://github.com/croffasia/itsaplan/issues/10)) ([3752de9](https://github.com/croffasia/itsaplan/commit/3752de9e8bd7fcba696ffca3f5f6f8a912ee8d98))
* **deps:** bump the npm_and_yarn group across 4 directories with 1 update ([#11](https://github.com/croffasia/itsaplan/issues/11)) ([4265cf1](https://github.com/croffasia/itsaplan/commit/4265cf1859baf173d73de2cf5a6812005f5511ff))


### Chores

* configure pre-1.0 versioning ([5459ede](https://github.com/croffasia/itsaplan/commit/5459edef997a42f01e1596a293ca2fec411d758c))
