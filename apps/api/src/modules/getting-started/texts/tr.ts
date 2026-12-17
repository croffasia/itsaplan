import type { GuideTexts } from './types';

export const tr: GuideTexts = {
  project: {
    name: 'İlk adımlar',
    description: "It's a Plan için kısa bir rehber. İhtiyacınız kalmadığında bu projeyi silin.",
  },
  initiative: {
    title: "It's a Plan kurulumu",
    description: [
      'Takımınız burada çalışmaya başlamadan önce yapılacaklar.',
      'Bu örnek bir girişimdir. İçindeki işleri tamamladıkça ilerlemesi artar.',
    ],
  },
  cycle: {
    name: 'İlk iki hafta',
    goal: 'Her şeyi kurmak ve ilk gerçek projeye başlamak.',
  },
  checklist: 'Adımlar',
  issues: (links) => ({
    board: {
      title: 'Panoyu tanıyın',
      description: [
        "Bu proje, It's a Plan için kısa bir rehberdir. Her iş bir adımdır ve adımları istediğiniz sırayla yapabilirsiniz.",
        'Şu anda bir işe bakıyorsunuz. Açıklaması, kontrol listesi ve durum, öncelik, bitiş tarihi gibi özellikleri var. Aşağıdaki adımları yaptıkça işaretleyin.',
        'Bazı işlere, konuyu daha ayrıntılı anlatan bir Belgeler sayfası eklenmiştir. Bu işte **Her şey nasıl düzenlenir** sayfası var: çalışma alanları, takımlar ve projeler nedir, ayarları nerededir.',
        `İhtiyacınız kalmadığında bu projeyi silebilirsiniz. Önce örnek girişimi silin: [It's a Plan kurulumu](${links.initiative}). Girişim projeyle birlikte silinmez. Ardından [takımınızın projelerini](${links.teamProjects}) açın ve **Projeyi sil** seçeneğini seçin.`,
      ],
      steps: [
        'Panoda bu işi In Progress sütununa sürükleyin',
        'Önceliğini ve bitiş tarihini belirleyin',
        'Panoda tablo için 2, geri dönmek için 1 tuşuna basın',
        '⌘K veya Ctrl+K tuşlarına basın ve bu işi başlığıyla bulun',
        'N tuşuna basın ve kendi işinizi oluşturun',
      ],
    },
    signUp: {
      title: 'Kimlerin kaydolabileceğini seçin',
      description: [
        'Şu anda bu siteyi açan herkes hesap oluşturabilir. Siteniz internete açıksa önce bunu değiştirin.',
        `Kimlerin kaydolabileceğini seçmek için [Kimlik Doğrulama](${links.authentication}) sayfasını, Google veya tekil oturum açma (SSO) bağlamak için [Kimlik Doğrulama Sağlayıcısı](${links.authProvider}) sayfasını açın.`,
        'Örneklem sahibi olarak ayarlayabileceğiniz diğer her şey ekteki **Tüm örneklemin ayarları** sayfasında.',
      ],
      steps: [
        'Kaydı “Yalnızca davetle” olarak ayarlayın',
        'Takımınız kullanıyorsa Google veya tekil oturum açmayı (SSO) bağlayın',
      ],
    },
    email: {
      title: 'E-postayı ayarlayın',
      description: [
        "It's a Plan, parola sıfırlama ve davetler için e-posta gönderir. E-posta ayarlanana kadar unutulan parolalar sıfırlanamaz ve davet bağlantılarını sizin göndermeniz gerekir.",
        `Eklemek için [E-posta Sağlayıcısı](${links.emailProvider}) sayfasını açın.`,
      ],
      steps: ['Bir SMTP sunucusu veya Resend ekleyin', 'Test e-postası gönderin'],
    },
    team: {
      title: 'Takımınızı davet edin',
      description: [
        'Kişiler önce takımınıza, sonra onları eklediğiniz projelere katılır.',
        `Birini davet etmek için [Takım üyeleri](${links.teamMembers}) sayfasını açın. E-posta henüz ayarlanmadıysa davet bağlantısını kopyalayın ve o kişiye özel olarak gönderin: bağlantıya sahip olan herkes onunla katılabilir.`,
        'Bu işe iki sayfa eklenmiştir. **Kişiler ve erişim** hangi rolü vereceğinizi açıklar. **Takımlar: oluşturma, ayrılma, silme** tek takım yetmediğinde işinize yarar.',
      ],
      steps: [
        'Bir takım arkadaşınızı e-postayla veya bağlantıyla davet edin',
        'Onu bir projeye ekleyin',
        'Ona bir iş atayın',
      ],
    },
    project: {
      title: 'İlk projenizi oluşturun',
      description: [
        'Bir proje; tek bir ürün, müşteri veya departman için yapılan çalışmaları bir arada tutar: pano, belgeler, döngüler ve kişiler.',
        'Başka bir araçtan mı geçiyorsunuz? Önce projeyi oluşturun, ardından ayarlarında **İçe/Dışa Aktarma** bölümünü açıp işlerinizi aktarın.',
        'Sütunları, iş türlerini veya alanları değiştirmek için ekteki **Projeyi işinize göre ayarlayın** sayfasına bakın.',
      ],
      steps: [
        'B tuşuna basın ve gerçek çalışmalarınız için bir proje oluşturun',
        'Eski bir aracınız varsa işleri oradan içe aktarın',
      ],
    },
    initiatives: {
      title: 'Girişimlerin nasıl çalıştığını görün',
      description: [
        'Bir girişim, lansman gibi tek bir hedefe götüren işleri bir araya getirir. İşler farklı projelerden gelebilir. Girişim, ne kadarının bittiğini ve zamanında ilerleyip ilerlemediğinizi gösterir.',
        `Bu iş örnek bir girişime ait: [It's a Plan kurulumu](${links.initiative}).`,
      ],
      steps: [
        'Bu işin ait olduğu girişimi açın',
        'İlerlemesine ve sağlık durumuna bakın',
        'Kendi hedefiniz için bir girişim oluşturun',
      ],
    },
    cycles: {
      title: 'Döngülerin nasıl çalıştığını görün',
      description: [
        'Döngü, örneğin iki hafta gibi sabit bir dönemdir. Takım, bu sürede bitirmeyi planladığı işleri seçer. Tamamlanmayan işler bir sonraki döngüye geçebilir.',
        'Girişim bir hedefle, döngü ise zamanla ilgilidir. Bir iş ikisinde de yer alabilir.',
        `Bu iş örnek bir döngüde: [İlk iki hafta](${links.cycle}).`,
      ],
      steps: [
        'Geçerli döngüyü açın',
        'Döngüye bir iş daha ekleyin',
        'Bu işi tamamlayın ve ilerlemenin nasıl değiştiğini görün',
      ],
    },
    agent: {
      title: 'Bir yapay zekâ ajanı ekleyin',
      description: [
        'Bir ajana, takım arkadaşınıza verir gibi iş verirsiniz. Ajan işi yapar ve sonucu işin içinde bildirir.',
        'İki türü vardır:',
        `- **Dahili** ajan burada, seçtiğiniz modelle çalışır. Önce [Entegrasyonlar](${links.integrations}) sayfasında bir yapay zekâ sağlayıcısının anahtarını ekleyin.\n- **Harici** ajan kendi bilgisayarınızda veya sunucunuzda çalışır, örneğin Claude Code.`,
        `Oluşturmak için [Yapay zekâ ajanları](${links.agents}) sayfasını açın.`,
        'Ekteki **Yapay zekâ ajanları nasıl çalışır** sayfası, bir ajanı neyin başlattığını ve çalışmasını ve maliyetini nerede göreceğinizi açıklar.',
      ],
      steps: [
        'Bir yapay zekâ sağlayıcısının anahtarını ekleyin veya kendi bilgisayarınızda bir ajan kurun',
        'Ajanı oluşturun ve projenize ekleyin',
        'Ona bir iş devredin',
      ],
    },
    repository: {
      title: 'Bir kod deposu bağlayın (isteğe bağlı)',
      description: [
        'Kod yazan takımlar için. Sizinki yazmıyorsa bu işi atlayın.',
        "Pull request'ler ilgili oldukları işlerde görünür. Bir pull request'e `Fixes KEY-123` yazın; birleştirildiğinde o iş kapanır.",
        'Projenizin ayarlarında **Kod Depoları** bölümünü açın.',
      ],
      steps: [
        'Projenize bir kod deposu bağlayın',
        'Bir pull request birleştirin ve işinin kapandığını görün',
      ],
    },
  }),
  pages: (links) => ({
    basics: {
      title: 'Her şey nasıl düzenlenir',
      content: [
        'Burada her şey üç düzeye ayrılır:',
        [
          '- **Çalışma alanı**, şirketinizin tamamıdır.',
          '- **Takım**, kişilerden ve yapay zekâ ajanlarından oluşan bir grup ve onların projeleridir.',
          '- **Proje**, bir ürün veya müşteri gibi tek bir çalışma konusudur. Kendi panosu, belgeleri ve döngüleri vardır.',
        ],
        '## Kim neyi görür',
        [
          '- Üyeler yalnızca eklendikleri projeleri görür.',
          '- Bir takımın sahipleri ve yöneticileri o takımın tüm projelerini görür.',
          '- Çalışma alanının sahibi ve yöneticileri içindeki tüm takımları ve projeleri görür.',
          '- Belgeler bölümündeki özel bir sayfayı yalnızca yazarı ve paylaştığı kişiler görür.',
        ],
        '## Ayarlar nerede',
        [
          '| Neyin ayarları | Nereden açılır |',
          '| --- | --- |',
          '| Hesabınız | Sağ üst köşedeki fotoğrafınız |',
          '| Bir proje | Proje menüsündeki **Proje ayarları** |',
          '| Bir takım | Kenar çubuğundaki **Projeler**, ardından **Takımlar** yanındaki dişli |',
          '| Çalışma alanı | Sol üst köşedeki çalışma alanı kutusu, ardından **Çalışma alanı ayarları** |',
          '| Tüm örneklem | Sol alt köşedeki kalkan. Yalnızca örneklem sahibi görür |',
        ],
      ],
    },
    teams: {
      title: 'Takımlar: oluşturma, ayrılma, silme',
      content: [
        'Takım; kendi projeleri, yapay zekâ ajanları ve ayarları olan bir gruptur. Küçük bir şirkete tek takım yeter. Bir grubun kendi projelerine ve yöneticilerine ihtiyacı olduğunda yeni bir takım oluşturun.',
        '## Takım oluşturma',
        [
          '1. Kenar çubuğunda **Projeler** bölümünü açın.',
          '2. **Takımlar** yanındaki **+** düğmesine basın ve bir ad girin.',
        ],
        `Yeni takımın sahibi siz olursunuz. Başlangıçta yalnızca çalışma alanının sahibi takım oluşturabilir. Başkalarına da izin vermek için [Çalışma alanı ayarları](${links.workspaceSettings}) sayfasında **Kimler takım oluşturabilir** ayarını değiştirin.`,
        '## Takımdan ayrılma',
        `[Takımın ayarlarını](${links.teamSettings}) açın ve **Takımdan ayrıl** seçeneğini seçin. Takımın tüm projelerinden de ayrılırsınız. Son sahip ayrılamaz: önce başka birini sahip yapın.`,
        '## Takımı silme',
        [
          `1. [Projelerini](${links.teamProjects}) silin.`,
          `2. [Yapay zekâ ajanlarını](${links.agents}) silin.`,
          `3. [Takımın ayarlarını](${links.teamSettings}) açın ve **Takımı sil** seçeneğini seçin.`,
        ],
        'Takımı çalışma alanının sahibi silerse takımın Belgeler sayfaları da silinir. Takımın diğer sahipleri önce bu sayfaları taşımalı veya silmelidir.',
        'Kişilerin hesapları ve diğer takımları kalır. Silinen bir takım geri getirilemez.',
      ],
    },
    access: {
      title: 'Kişiler ve erişim',
      content: [
        'Erişim iki bölümden oluşur: kişinin takımdaki rolü ve her projedeki rolü.',
        '## Takımdaki roller',
        [
          '| Rol | Neler yapabilir |',
          '| --- | --- |',
          '| **Sahip** | Takımı yönetir: adını, rollerini ve kimlerin içinde olduğunu. Takımın tüm projelerine tam erişimi vardır |',
          '| **Yönetici** | Proje oluşturur ve yönetir, kişi davet eder. Takımın tüm projelerini görür ve kendini herhangi birinin sahibi yapabilir |',
          '| **Üye** | Eklendiği projelerde çalışır |',
        ],
        `Rolü birini davet ederken seçersiniz, sonra [Takım üyeleri](${links.teamMembers}) sayfasında değiştirebilirsiniz.`,
        '## Projedeki roller',
        'Proje rolü, kişinin projede neler yapabileceğini belirler: örneğin işleri düzenler ama ayarları değiştiremez. Yeni kişiler **Member** rolünü alır. Bu rolle işler, girişimler, döngüler ve belgelerle çalışılır, ancak projenin yapısı değiştirilemez.',
        `Başka bir şeye mi ihtiyacınız var, örneğin bir müşteri için yalnızca okuma erişimine? [Proje rolleri](${links.projectRoles}) sayfasında kendi rolünüzü oluşturun. Takımın tüm projelerinde kullanılabilir.`,
        '## Biri ayrıldığında',
        `Kişiyi [Takım üyeleri](${links.teamMembers}) sayfasından çıkarın. Takımın tüm projelerine erişimini kaybeder. Aynı zamanda çalışma alanı yöneticisiyse [Çalışma alanı ayarları](${links.workspaceSettings}) sayfasındaki **Yöneticiler** bölümünden de çıkarın, yoksa projeleri görmeye devam eder. İşleri üzerinde atanmış olarak kalır, bu yüzden onları başka birine devredin.`,
      ],
    },
    agents: {
      title: 'Yapay zekâ ajanları nasıl çalışır',
      content: [
        'Yapay zekâ ajanı bir takıma aittir ve tıpkı bir kişi gibi, eklediğiniz projelerde çalışır.',
        '## İki tür ajan',
        [
          `- **Dahili** ajan burada, seçtiğiniz modelle çalışır. [Entegrasyonlar](${links.integrations}) sayfasında ekleyeceğiniz bir yapay zekâ sağlayıcısı anahtarına ihtiyacı vardır.`,
          '- **Harici** ajan kendi bilgisayarınızda veya sunucunuzda çalışır, örneğin Claude Code.',
        ],
        '## Ajanı ne başlatır',
        [
          '- **Devretme:** ajanı bir işin temsilcisi olarak seçin.',
          '- **Bahsetme:** bir işteki veya sayfadaki yoruma @ ve ajanın adını yazın.',
          '- **Sohbet:** ona Ana sayfada veya bir projede yazın.',
          '- **Zamanlama:** proje menüsündeki **Zamanlamalar** bölümünde ona tekrarlanan bir görev verin.',
          "- **Akış** (It's a Plan Pro sürümünde): birkaç ajan sırayla çalışır ve her biri sonucunu bir sonrakine aktarır. Proje menüsündeki **Akışlar** bölümünde ayarlayın.",
        ],
        '## Ajan neler yapabilir',
        'Sınırlarını, kişilerde olduğu gibi projedeki rolü belirler. Ona ayrıca şunları verebilirsiniz:',
        [
          `- Başka hizmetleri kullanması için [araçlar](${links.agentTools}).`,
          `- Dahili ajanlar için [yetenekler](${links.agentSkills}): bir kez yazıp birkaç ajanda açtığınız talimatlar.`,
        ],
        '## Çalışmasını ve maliyetini kontrol etme',
        [
          `- [Ajan çalıştırmaları](${links.agentRuns}) neyin çalıştığını, neyin beklediğini ve neyin başarısız olduğunu gösterir. Bir çalıştırmayı oradan durdurabilirsiniz.`,
          `- [Kullanım](${links.agentUsage}) ajanların modellere ne kadar harcadığını gösterir.`,
        ],
      ],
    },
    setup: {
      title: 'Projeyi işinize göre ayarlayın',
      content: [
        'Yeni bir proje kullanıma hazırdır. Bir şeyin eksik olduğunu fark ettiğinizde değiştirin. Bunların hepsi **Proje ayarları** içindedir.',
        [
          '| Bölüm | Ne işe yarar |',
          '| --- | --- |',
          '| **Genel** | Döngüler veya notlar gibi ihtiyacınız olmayan bölümleri kapatmak. İçerikleri saklanır |',
          '| **Durumlar** | Panonun sütunlarını yeniden adlandırmak veya Review gibi kendi sütunlarınızı eklemek |',
          '| **İş türleri** | Hatalar ve yeni özellikler gibi farklı çalışma türlerini ayırmak |',
          '| **Etiketler** | Filtreleyebilmek için işleri konuya göre işaretlemek |',
          '| **Özel alanlar** | Müşteri veya bütçe gibi kendi verilerinizi işte tutmak |',
          '| **İş şablonları** | Benzer işlere hazırladığınız bir metinle başlamak |',
          '| **Eylemler** | Bir işin birkaç özelliğini tek düğmeyle değiştirmek |',
        ],
        '## Az ile başlayın',
        'İlk hafta standart sütunları ve iki üç etiketi kullanın. Her ek alan, doldurulması gereken bir şey daha demektir.',
      ],
    },
    instance: {
      title: 'Tüm örneklemin ayarları',
      content: [
        'İlk hesabı siz oluşturdunuz, bu yüzden örneklem sahibi sizsiniz. Bu ayarları yalnızca siz açabilirsiniz: sol alt köşedeki kalkana basın.',
        [
          '| Bölüm | Orada neye karar verilir |',
          '| --- | --- |',
          `| [Kimlik Doğrulama](${links.authentication}) | Kimlerin kaydolabileceği ve nasıl giriş yapıldığı |`,
          `| [Kimlik Doğrulama Sağlayıcısı](${links.authProvider}) | Google ile giriş veya tekil oturum açma (SSO) |`,
          `| [E-posta Sağlayıcısı](${links.emailProvider}) | Parola sıfırlama e-postalarının ve davetlerin nasıl gönderildiği |`,
          `| [Kullanıcılar](${links.users}) | Tüm hesaplar: kişinin nelere erişebildiğini görmek veya hesabı silmek |`,
          `| [Sistem rolleri](${links.systemRoles}) | Her takımın aldığı proje rolleri |`,
          `| [Depolama](${links.storage}) | Dosyaların ne kadar büyük olabileceği ve bir projenin ne kadar alan aldığı |`,
          `| [Genel](${links.instanceGeneral}) | Herkese açık bağlantılar, API erişimi ve yapay zekâ ajanları için sınırlar |`,
        ],
        '## Önce bunları yapın',
        [
          '1. Bu siteye internetten erişilebiliyorsa kimlerin kaydolabileceğini seçin.',
          '2. E-postayı ayarlayın. E-posta olmadan kimse unuttuğu parolayı sıfırlayamaz.',
        ],
      ],
    },
    hosting: {
      title: 'Kendi sunucunuz veya Cloud',
      content: [
        "It's a Plan uygulamasını kendi sunucunuzda çalıştırabilirsiniz veya It's a Plan Cloud ile bunu sizin için biz yaparız. Uygulama aynıdır. Fark, onunla kimin ilgilendiğidir.",
        [
          '|  | Kendi sunucunuz | Cloud |',
          '| --- | --- | --- |',
          '| **Sunucu** | Siz kurar ve ödersiniz | Biz işletiriz |',
          '| **Güncellemeler** | Siz yüklersiniz | Biz yükleriz |',
          '| **Yedekler** | Düzenli yedekleri siz ayarlarsınız. Bir güncelleme veritabanını değiştirmeden önce ayrıca bir kopyası kaydedilir | Her gün biz alırız |',
          '| **Adres** | Kendi alan adınız | acme.itsaplan.cloud gibi bir adres |',
          "| **Veriler nerede** | Sunucunuzda | AB'deki sunucularda, ayrı bir veritabanında |",
          '| **Kişiler** | Sınırsız | Sınırsız |',
          '| **Depolama ve ajan çalıştırmaları** | Sunucunuzun kaldırdığı kadar | Plana göre değişir |',
          '| **Fiyat** | Community sürümü ücretsizdir. Team ve Pro ücretlidir, tüm örneklem için tek fiyat | Çalışma alanı başına ödenir, Team veya Pro lisansı dahildir |',
        ],
        'Yapay zekâ ajanları her iki durumda da kendi anahtarlarınızı kullanır ve ödemeyi doğrudan yapay zekâ sağlayıcısına yaparsınız.',
        '## Hangisini seçmeli',
        [
          '- **Kendi sunucunuz**: takımda onunla ilgilenecek biri varsa veya verilerinizin sizde kalması gerekiyorsa.',
          '- **Cloud**: sunucular, güncellemeler ve yedeklerle uğraşmak istemiyorsanız.',
        ],
        'Güncel fiyatlar: [Cloud](https://itsaplan.dev/cloud), [kendi sunucunuz için Team ve Pro](https://itsaplan.dev/pro).',
      ],
    },
  }),
};
