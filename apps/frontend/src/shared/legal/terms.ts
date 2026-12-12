/** The user terms and privacy policy, in every language of the app. Changing the text materially means raising TERMS_VERSION. */
export const TERMS_VERSION = '2026-12-13';

export interface LegalDoc {
  title: string;
  intro: string;
  /** The four lines shown on the consent screen. */
  summary: string[];
  sections: { title: string; items: string[] }[];
}

export const LEGAL: Record<'ru' | 'uz-Cyrl' | 'uz-Latn', LegalDoc> = {
  ru: {
  "title": "Условия использования и политика конфиденциальности",
  "intro": "Пожалуйста, прочитайте это перед использованием VantoraFX.",
  "summary": [
    "Приложение полностью бесплатное: мы не просим денег, переводов и данных банковских карт.",
    "Сделки в приложении виртуальные, а сигналы — не финансовый совет. Торговля на реальных рынках — ваш собственный выбор, и весь риск на вас.",
    "Мы храним имя, логин, телефон и (если вы указали) email и Telegram. Пароль хранится только в зашифрованном виде.",
    "Ваши данные, включая номер телефона, мы не передаём третьим лицам."
  ],
  "sections": [
    {
      "title": "О сервисе",
      "items": [
        "VantoraFX — аналитический сервис: сигналы, разбор рынка, стратегии и статистика.",
        "Сделки в приложении виртуальные (учебные). Мы не принимаем деньги, не торгуем за вас и не совершаем операций на вашем счёте.",
        "Пользоваться приложением можно совершенно бесплатно. Мы никогда не просим оплату, переводы, пополнение и данные банковских карт. Если кто-то просит деньги от нашего имени — это мошенники."
      ]
    },
    {
      "title": "Риск",
      "items": [
        "Сигналы и аналитика носят информационный характер. Это не инвестиционная рекомендация и не гарантия прибыли.",
        "Торговля на реальных рынках (золото, валюта, криптовалюты и другие) связана с высоким риском потери капитала. Прошлые результаты не гарантируют будущих.",
        "Решение торговать на реальные деньги вы принимаете сами. Весь риск и ответственность за такие решения — на вас. Сервис и его авторы не отвечают за убытки."
      ]
    },
    {
      "title": "Какие данные мы храним",
      "items": [
        "Имя, логин и номер телефона (при регистрации); email — если вы его указали.",
        "Telegram id, имя пользователя и имя — если вы входите через Telegram.",
        "Пароль хранится только в виде необратимого хэша: прочитать его нельзя даже нам.",
        "Ваши настройки, включённые стратегии и история виртуальных сделок."
      ]
    },
    {
      "title": "Как мы используем данные",
      "items": [
        "Чтобы вы могли войти, а мы — защитить аккаунт и восстановить доступ.",
        "Чтобы работали ваши стратегии, сделки и статистика.",
        "Для связи по вопросам сервиса. Номер телефона мы не используем для рекламы."
      ]
    },
    {
      "title": "Мы не передаём данные третьим лицам",
      "items": [
        "Номер телефона и другие личные данные мы не продаём, не передаём и не раскрываем третьим лицам.",
        "Исключение — случаи, когда этого прямо требует закон.",
        "Данные хранятся на защищённом сервере сервиса, доступ к ним ограничен."
      ]
    },
    {
      "title": "Ваши права",
      "items": [
        "Вы можете попросить исправить или полностью удалить ваши данные и аккаунт: напишите нашему боту @vantorafx_bot.",
        "Данные хранятся, пока у вас есть аккаунт."
      ]
    },
    {
      "title": "Согласие",
      "items": [
        "Регистрируясь или входя в приложение, вы подтверждаете, что прочитали эти условия и принимаете их. Без согласия пользоваться приложением нельзя.",
        "Если условия существенно изменятся, мы попросим согласиться снова."
      ]
    }
  ]
},
  'uz-Cyrl': {
  "title": "Фойдаланиш шартлари ва махфийлик сиёсати",
  "intro": "VantoraFX дан фойдаланишдан олдин, илтимос, буни ўқинг.",
  "summary": [
    "Илова бутунлай бепул: биз пул, ўтказма ва банк картаси маълумотларини сўрамаймиз.",
    "Иловадаги битимлар виртуал, сигналлар эса молиявий маслаҳат эмас. Ҳақиқий бозорларда савдо қилиш — ўзингизнинг танловингиз, барча хавф сизда.",
    "Биз исм, логин, телефон ва (кўрсатган бўлсангиз) email ҳамда Telegram маълумотларини сақлаймиз. Парол фақат шифрланган ҳолда сақланади.",
    "Маълумотларингизни, шу жумладан телефон рақамингизни, учинчи шахсларга бермаймиз."
  ],
  "sections": [
    {
      "title": "Хизмат ҳақида",
      "items": [
        "VantoraFX — таҳлилий хизмат: сигналлар, бозор таҳлили, стратегиялар ва статистика.",
        "Иловадаги битимлар виртуал (ўқув). Биз пул қабул қилмаймиз, сизнинг ўрнингизга савдо қилмаймиз ва ҳисобингизда операциялар бажармаймиз.",
        "Иловадан бутунлай бепул фойдаланиш мумкин. Биз ҳеч қачон тўлов, ўтказма, ҳисобни тўлдириш ва банк картаси маълумотларини сўрамаймиз. Кимдир бизнинг номимиздан пул сўраса — бу фирибгарлар."
      ]
    },
    {
      "title": "Хавф",
      "items": [
        "Сигналлар ва таҳлил ахборот хусусиятига эга. Бу инвестиция тавсияси ҳам, фойда кафолати ҳам эмас.",
        "Ҳақиқий бозорларда (олтин, валюта, криптовалюта ва бошқалар) савдо қилиш капитални йўқотишнинг юқори хавфи билан боғлиқ. Ўтган натижалар келажакдаги натижаларни кафолатламайди.",
        "Ҳақиқий пулга савдо қилиш ҳақидаги қарорни ўзингиз қабул қиласиз. Бундай қарорлар учун барча хавф ва жавобгарлик сизда. Хизмат ва унинг муаллифлари зарарлар учун жавоб бермайди."
      ]
    },
    {
      "title": "Қандай маълумотларни сақлаймиз",
      "items": [
        "Исм, логин ва телефон рақами (рўйхатдан ўтишда); email — агар кўрсатган бўлсангиз.",
        "Telegram id, фойдаланувчи номи ва исм — агар Telegram орқали кирсангиз.",
        "Парол фақат қайтариб бўлмайдиган хеш кўринишида сақланади: уни ҳатто биз ҳам ўқий олмаймиз.",
        "Созламаларингиз, ёқилган стратегиялар ва виртуал битимлар тарихи."
      ]
    },
    {
      "title": "Маълумотлардан қандай фойдаланамиз",
      "items": [
        "Сиз кира олишингиз, биз эса ҳисобни ҳимоя қилишимиз ва киришни тиклашимиз учун.",
        "Стратегияларингиз, битимларингиз ва статистикангиз ишлаши учун.",
        "Хизмат масалалари бўйича алоқа учун. Телефон рақамини реклама учун ишлатмаймиз."
      ]
    },
    {
      "title": "Маълумотларни учинчи шахсларга бермаймиз",
      "items": [
        "Телефон рақами ва бошқа шахсий маълумотларни сотмаймиз, бермаймиз ва учинчи шахсларга ошкор қилмаймиз.",
        "Истисно — қонун буни аниқ талаб қилган ҳолатлар.",
        "Маълумотлар хизматнинг ҳимояланган серверида сақланади, уларга кириш чекланган."
      ]
    },
    {
      "title": "Сизнинг ҳуқуқларингиз",
      "items": [
        "Маълумотларингиз ва ҳисобингизни тузатишни ёки бутунлай ўчиришни сўрашингиз мумкин: ботимиз @vantorafx_bot га ёзинг.",
        "Маълумотлар ҳисобингиз мавжуд бўлгунча сақланади."
      ]
    },
    {
      "title": "Рози бўлиш",
      "items": [
        "Иловада рўйхатдан ўтиб ёки кириб, сиз ушбу шартларни ўқиганингизни ва қабул қилишингизни тасдиқлайсиз. Розилик бўлмаса, иловадан фойдаланиб бўлмайди.",
        "Шартлар сезиларли ўзгарса, яна розилик сўраймиз."
      ]
    }
  ]
},
  'uz-Latn': {
  "title": "Foydalaniş şartlari va maxfiylik siyosati",
  "intro": "VantoraFX dan foydalanişdan oldin, iltimos, şuni öqing.",
  "summary": [
    "Ilova butunlay bepul: biz pul, ötkazma va bank kartasi maʼlumotlarini söramaymiz.",
    "Ilovadagi bitimlar virtual, signallar esa moliyaviy maslahat emas. Haqiqiy bozorlarda savdo qiliş — özingizning tanlovingiz, barça xavf sizda.",
    "Biz ism, login, telefon va (körsatgan bölsangiz) email hamda Telegram maʼlumotlarini saqlaymiz. Parol faqat şifrlangan holda saqlanadi.",
    "Maʼlumotlaringizni, şu jumladan telefon raqamingizni, uçinçi şaxslarga bermaymiz."
  ],
  "sections": [
    {
      "title": "Xizmat haqida",
      "items": [
        "VantoraFX — tahliliy xizmat: signallar, bozor tahlili, strategiyalar va statistika.",
        "Ilovadagi bitimlar virtual (öquv). Biz pul qabul qilmaymiz, sizning örningizga savdo qilmaymiz va hisobingizda operatsiyalar bajarmaymiz.",
        "Ilovadan butunlay bepul foydalaniş mumkin. Biz heç qaçon tölov, ötkazma, hisobni töldiriş va bank kartasi maʼlumotlarini söramaymiz. Kimdir bizning nomimizdan pul sörasa — bu firibgarlar."
      ]
    },
    {
      "title": "Xavf",
      "items": [
        "Signallar va tahlil axborot xarakteriga ega. Bu investitsiya tavsiyasi ham, foyda kafolati ham emas.",
        "Haqiqiy bozorlarda (oltin, valyuta, kriptovalyuta va boşqalar) savdo qiliş kapitalni yöqotişning yuqori xavfi bilan boğliq. Ötgan natijalar kelajakdagi natijalarni kafolatlamaydi.",
        "Haqiqiy pulga savdo qiliş haqidagi qarorni özingiz qabul qilasiz. Bunday qarorlar uçun barça xavf va javobgarlik sizda. Xizmat va uning mualliflari zararlar uçun javob bermaydi."
      ]
    },
    {
      "title": "Qanday maʼlumotlarni saqlaymiz",
      "items": [
        "Ism, login va telefon raqami (röyxatdan ötişda); email — agar körsatgan bölsangiz.",
        "Telegram id, foydalanuvçi nomi va ism — agar Telegram orqali kirsangiz.",
        "Parol faqat qaytarib bölmaydigan xeş körinişida saqlanadi: uni hatto biz ham öqiy olmaymiz.",
        "Sozlamalaringiz, yoqilgan strategiyalar va virtual bitimlar tarixi."
      ]
    },
    {
      "title": "Maʼlumotlardan qanday foydalanamiz",
      "items": [
        "Siz kira olişingiz, biz esa hisobni himoya qilişimiz va kirişni tiklaşimiz uçun.",
        "Strategiyalaringiz, bitimlaringiz va statistikangiz işlaşi uçun.",
        "Xizmat masalalari böyiça aloqa uçun. Telefon raqamini reklama uçun işlatmaymiz."
      ]
    },
    {
      "title": "Maʼlumotlarni uçinçi şaxslarga bermaymiz",
      "items": [
        "Telefon raqami va boşqa şaxsiy maʼlumotlarni sotmaymiz, bermaymiz va uçinçi şaxslarga oşkor qilmaymiz.",
        "Istisno — qonun buni aniq talab qilgan holatlar.",
        "Maʼlumotlar xizmatning himoyalangan serverida saqlanadi, ularga kiriş çeklangan."
      ]
    },
    {
      "title": "Sizning huquqlaringiz",
      "items": [
        "Maʼlumotlaringiz va hisobingizni tuzatişni yoki butunlay öçirişni söraşingiz mumkin: botimiz @vantorafx_bot ga yozing.",
        "Maʼlumotlar hisobingiz mavjud bölgunça saqlanadi."
      ]
    },
    {
      "title": "Rozilik",
      "items": [
        "Ilovada röyxatdan ötib yoki kirib, siz uşbu şartlarni öqiganingizni va qabul qilişingizni tasdiqlaysiz. Rozilik bölmasa, ilovadan foydalanib bölmaydi.",
        "Şartlar sezilarli özgarsa, yana rozilik söraymiz."
      ]
    }
  ]
},
};
