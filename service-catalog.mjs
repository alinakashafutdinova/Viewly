export const categories={
  "design": [
    "logo",
    "branding",
    "illustration",
    "presentation",
    "uiux",
    "print",
    "social_design",
    "packaging",
    "other"
  ],
  "development": [
    "website",
    "webapp",
    "automation",
    "fix",
    "mobile_app",
    "bot",
    "testing",
    "other"
  ],
  "photo": [
    "shoot",
    "retouch",
    "product_photo",
    "photo_restore",
    "other"
  ],
  "video": [
    "editing",
    "motion",
    "video_shoot",
    "shorts",
    "other"
  ],
  "writing": [
    "copy",
    "translation",
    "proofreading",
    "script",
    "transcription",
    "other"
  ],
  "marketing": [
    "smm",
    "ads",
    "seo",
    "strategy",
    "analytics",
    "other"
  ],
  "three_d": [
    "modeling",
    "render",
    "animation3d",
    "game_assets",
    "other"
  ],
  "audio": [
    "voiceover",
    "audio_edit",
    "music",
    "mixing",
    "other"
  ],
  "education": [
    "tutoring",
    "course",
    "consult",
    "other"
  ],
  "business": [
    "spreadsheet",
    "business_plan",
    "document_format",
    "data_entry",
    "other"
  ],
  "architecture": [
    "interior",
    "floorplan",
    "architecture_viz",
    "other"
  ],
  "fashion": [
    "styling",
    "fashion_design",
    "pattern",
    "other"
  ],
  "other": [
    "other"
  ]
};
export const serviceLabels={
  "design": "Графический дизайн",
  "logo": "Логотип",
  "branding": "Фирменный стиль",
  "illustration": "Иллюстрация",
  "presentation": "Презентация",
  "uiux": "UI/UX-дизайн",
  "print": "Полиграфия",
  "social_design": "Дизайн соцсетей",
  "packaging": "Упаковка",
  "development": "IT и разработка",
  "website": "Сайт",
  "webapp": "Веб-приложение",
  "automation": "Автоматизация",
  "fix": "Доработка",
  "mobile_app": "Мобильное приложение",
  "bot": "Чат-бот",
  "testing": "Тестирование",
  "photo": "Фото и ретушь",
  "shoot": "Фотосъёмка",
  "retouch": "Ретушь",
  "product_photo": "Предметная съёмка",
  "photo_restore": "Восстановление фото",
  "video": "Видео и анимация",
  "editing": "Монтаж",
  "motion": "Моушн-дизайн",
  "video_shoot": "Видеосъёмка",
  "shorts": "Короткие ролики",
  "writing": "Тексты и переводы",
  "copy": "Копирайтинг",
  "translation": "Перевод",
  "proofreading": "Редактура",
  "script": "Сценарий",
  "transcription": "Расшифровка аудио",
  "marketing": "Маркетинг и реклама",
  "smm": "Ведение соцсетей",
  "ads": "Настройка рекламы",
  "seo": "SEO",
  "strategy": "Маркетинговая стратегия",
  "analytics": "Аналитика",
  "three_d": "3D и визуализация",
  "modeling": "3D-моделирование",
  "render": "Визуализация",
  "animation3d": "3D-анимация",
  "game_assets": "Игровые ассеты",
  "audio": "Музыка и звук",
  "voiceover": "Озвучка",
  "audio_edit": "Монтаж аудио",
  "music": "Музыка на заказ",
  "mixing": "Сведение",
  "education": "Обучение и консультации",
  "tutoring": "Индивидуальные занятия",
  "course": "Учебные материалы",
  "consult": "Консультация",
  "business": "Бизнес и документы",
  "spreadsheet": "Таблицы и отчёты",
  "business_plan": "Бизнес-план",
  "document_format": "Оформление документов",
  "data_entry": "Ввод данных",
  "architecture": "Интерьер и архитектура",
  "interior": "Дизайн интерьера",
  "floorplan": "Планировка",
  "architecture_viz": "Архитектурная визуализация",
  "fashion": "Мода и стиль",
  "styling": "Подбор образов",
  "fashion_design": "Дизайн одежды",
  "pattern": "Лекала",
  "other": "Другое"
};
export const briefQuestions={
  "presentation": [
    {
      "label": "Что нужно сделать?",
      "options": [
        "Оформить с нуля",
        "Редизайн существующей презентации",
        "Доработать отдельные слайды",
        "Создать шаблон"
      ]
    },
    {
      "label": "Сколько слайдов?",
      "number": true,
      "min": 1,
      "max": 500
    },
    {
      "label": "В каком формате нужен результат?",
      "options": [
        "PowerPoint",
        "Google Slides",
        "PDF",
        "Figma",
        "Обсудить с исполнителем"
      ]
    }
  ],
  "logo": [
    {
      "label": "Какой логотип нужен?",
      "options": [
        "Новый логотип",
        "Редизайн логотипа",
        "Доработка имеющегося"
      ]
    },
    {
      "label": "Название бренда",
      "placeholder": "Например, название компании"
    }
  ],
  "branding": [
    {
      "label": "Что входит в задачу?",
      "options": [
        "Айдентика с нуля",
        "Обновление фирменного стиля",
        "Брендбук"
      ]
    },
    {
      "label": "Какие носители нужны?",
      "placeholder": "Визитки, упаковка, соцсети"
    }
  ],
  "illustration": [
    {
      "label": "В каком стиле?",
      "options": [
        "Векторная",
        "Растровая",
        "Детская",
        "Обсудить стиль"
      ]
    },
    {
      "label": "Количество иллюстраций",
      "number": true,
      "min": 1,
      "max": 500
    }
  ],
  "uiux": [
    {
      "label": "Что проектируем?",
      "options": [
        "Мобильное приложение",
        "Веб-сайт",
        "Личный кабинет",
        "Редизайн"
      ]
    },
    {
      "label": "Примерное количество экранов",
      "number": true,
      "min": 1,
      "max": 500
    }
  ],
  "print": [
    {
      "label": "Какой материал?",
      "options": [
        "Листовка",
        "Буклет",
        "Плакат",
        "Визитка"
      ]
    },
    {
      "label": "Размер и тираж",
      "placeholder": "A4, 100 экземпляров"
    }
  ],
  "social_design": [
    {
      "label": "Для каких площадок?",
      "placeholder": "VK, Telegram, другие"
    },
    {
      "label": "Количество макетов",
      "number": true,
      "min": 1,
      "max": 500
    }
  ],
  "packaging": [
    {
      "label": "Какой продукт?",
      "placeholder": "Тип товара и упаковки"
    },
    {
      "label": "Размеры и требования",
      "placeholder": "Размер, материал, печать"
    }
  ],
  "website": [
    {
      "label": "Какой сайт нужен?",
      "options": [
        "Лендинг",
        "Интернет-магазин",
        "Корпоративный сайт",
        "Редизайн или доработка"
      ]
    },
    {
      "label": "Что должно быть на сайте?",
      "placeholder": "Страницы, корзина, личный кабинет"
    }
  ],
  "webapp": [
    {
      "label": "Назначение приложения",
      "placeholder": "Какие задачи решает?"
    },
    {
      "label": "Основные функции",
      "placeholder": "Авторизация, база данных, интеграции"
    }
  ],
  "automation": [
    {
      "label": "Какой процесс нужно автоматизировать?",
      "placeholder": "Что сейчас делается вручную"
    },
    {
      "label": "С какими сервисами работать?",
      "placeholder": "Таблицы, CRM, API"
    }
  ],
  "fix": [
    {
      "label": "Технологии проекта",
      "placeholder": "Например, PHP, React"
    },
    {
      "label": "Что не работает или нужно изменить?",
      "placeholder": "Кратко опишите проблему"
    }
  ],
  "mobile_app": [
    {
      "label": "Для какой платформы?",
      "options": [
        "Android",
        "iOS",
        "Обе платформы"
      ]
    },
    {
      "label": "Основные функции",
      "placeholder": "Что должно уметь приложение"
    }
  ],
  "bot": [
    {
      "label": "Для какой площадки?",
      "options": [
        "Telegram",
        "VK",
        "Сайт",
        "Другое"
      ]
    },
    {
      "label": "Что должен делать бот?",
      "placeholder": "Ответы, заявки, уведомления"
    }
  ],
  "testing": [
    {
      "label": "Что проверяем?",
      "options": [
        "Сайт",
        "Приложение",
        "API"
      ]
    },
    {
      "label": "Объём тестирования",
      "placeholder": "Сценарии, устройства, браузеры"
    }
  ],
  "shoot": [
    {
      "label": "Вид съёмки",
      "options": [
        "Портретная",
        "Семейная",
        "Мероприятие",
        "Коммерческая"
      ]
    },
    {
      "label": "Город и место съёмки",
      "placeholder": "Например, Москва, студия"
    }
  ],
  "retouch": [
    {
      "label": "Количество фотографий",
      "number": true,
      "min": 1,
      "max": 1000
    },
    {
      "label": "Тип обработки",
      "options": [
        "Базовая коррекция",
        "Глубокая ретушь",
        "Удаление объектов"
      ]
    }
  ],
  "product_photo": [
    {
      "label": "Количество товаров",
      "number": true,
      "min": 1,
      "max": 1000
    },
    {
      "label": "Город или способ передачи товаров",
      "placeholder": "Место съёмки"
    }
  ],
  "photo_restore": [
    {
      "label": "Количество фотографий",
      "number": true,
      "min": 1,
      "max": 1000
    },
    {
      "label": "Что нужно восстановить?",
      "placeholder": "Цвет, повреждения, резкость"
    }
  ],
  "editing": [
    {
      "label": "Длительность исходного видео",
      "placeholder": "Например, 40 минут"
    },
    {
      "label": "Длительность готового видео",
      "placeholder": "Например, 3 минуты"
    }
  ],
  "motion": [
    {
      "label": "Длительность анимации",
      "placeholder": "Например, 15 секунд"
    },
    {
      "label": "Формат и стиль",
      "placeholder": "Логотип, титры, 2D"
    }
  ],
  "video_shoot": [
    {
      "label": "Город и место съёмки",
      "placeholder": "Где будет съёмка"
    },
    {
      "label": "Длительность съёмки",
      "placeholder": "Например, 4 часа"
    }
  ],
  "shorts": [
    {
      "label": "Количество роликов",
      "number": true,
      "min": 1,
      "max": 500
    },
    {
      "label": "Платформа и длительность",
      "placeholder": "Shorts, Reels, 30 секунд"
    }
  ],
  "copy": [
    {
      "label": "Тип текста",
      "placeholder": "Статья, пост, карточка товара"
    },
    {
      "label": "Объём текста",
      "placeholder": "Например, 5000 знаков"
    }
  ],
  "translation": [
    {
      "label": "С какого и на какой язык?",
      "placeholder": "Английский → русский"
    },
    {
      "label": "Объём и тематика",
      "placeholder": "10 страниц, технический текст"
    }
  ],
  "proofreading": [
    {
      "label": "Тип и объём материала",
      "placeholder": "Статья, 20 страниц"
    }
  ],
  "script": [
    {
      "label": "Формат и длительность",
      "placeholder": "Ролик, 60 секунд"
    }
  ],
  "transcription": [
    {
      "label": "Язык и длительность записи",
      "placeholder": "Русский, 45 минут"
    }
  ],
  "smm": [
    {
      "label": "Площадки и тематика",
      "placeholder": "VK, Telegram, магазин"
    },
    {
      "label": "Период работы",
      "placeholder": "Например, месяц"
    }
  ],
  "ads": [
    {
      "label": "Площадка и рекламный бюджет",
      "placeholder": "VK, Яндекс, бюджет в месяц"
    }
  ],
  "seo": [
    {
      "label": "Сайт и целевой регион",
      "placeholder": "Адрес сайта, город"
    }
  ],
  "strategy": [
    {
      "label": "Бизнес и цель",
      "placeholder": "Новый продукт, рост заявок"
    }
  ],
  "analytics": [
    {
      "label": "Данные и цель анализа",
      "placeholder": "Продажи, рекламные отчёты"
    }
  ],
  "modeling": [
    {
      "label": "Количество моделей",
      "number": true,
      "min": 1,
      "max": 500
    },
    {
      "label": "Формат и назначение",
      "placeholder": "OBJ, Blender, игра"
    }
  ],
  "render": [
    {
      "label": "Количество ракурсов",
      "number": true,
      "min": 1,
      "max": 100
    },
    {
      "label": "Что визуализируем?",
      "placeholder": "Интерьер, предмет, здание"
    }
  ],
  "animation3d": [
    {
      "label": "Длительность и стиль",
      "placeholder": "30 секунд, продуктовая анимация"
    }
  ],
  "game_assets": [
    {
      "label": "Количество объектов",
      "number": true,
      "min": 1,
      "max": 1000
    },
    {
      "label": "Движок и стиль",
      "placeholder": "Unity, low poly"
    }
  ],
  "voiceover": [
    {
      "label": "Язык и длительность",
      "placeholder": "Русский, 2 минуты"
    },
    {
      "label": "Характер голоса",
      "placeholder": "Спокойный, рекламный"
    }
  ],
  "audio_edit": [
    {
      "label": "Длительность и задача",
      "placeholder": "Подкаст, удаление шума"
    }
  ],
  "music": [
    {
      "label": "Жанр и длительность",
      "placeholder": "Электронная музыка, 30 секунд"
    }
  ],
  "mixing": [
    {
      "label": "Количество дорожек",
      "number": true,
      "min": 1,
      "max": 500
    }
  ],
  "tutoring": [
    {
      "label": "Предмет и уровень",
      "placeholder": "Английский, начинающий"
    },
    {
      "label": "График занятий",
      "placeholder": "Два раза в неделю"
    }
  ],
  "course": [
    {
      "label": "Тема и формат",
      "placeholder": "Уроки, тесты, презентации"
    }
  ],
  "consult": [
    {
      "label": "Тема консультации",
      "placeholder": "Какой вопрос нужно решить?"
    }
  ],
  "spreadsheet": [
    {
      "label": "Тип таблицы и данные",
      "placeholder": "Учёт продаж, Excel"
    }
  ],
  "business_plan": [
    {
      "label": "Сфера бизнеса и цель",
      "placeholder": "Кофейня, расчёт расходов"
    }
  ],
  "document_format": [
    {
      "label": "Тип и объём документа",
      "placeholder": "Отчёт, 20 страниц"
    }
  ],
  "data_entry": [
    {
      "label": "Источник и объём данных",
      "placeholder": "100 строк, PDF в Excel"
    }
  ],
  "interior": [
    {
      "label": "Площадь помещения, м²",
      "number": true,
      "min": 1,
      "max": 10000
    },
    {
      "label": "Тип помещения и стиль",
      "placeholder": "Квартира, минимализм"
    }
  ],
  "floorplan": [
    {
      "label": "Площадь помещения, м²",
      "number": true,
      "min": 1,
      "max": 10000
    },
    {
      "label": "Что нужно изменить?",
      "placeholder": "Зонирование, расстановка мебели"
    }
  ],
  "architecture_viz": [
    {
      "label": "Количество ракурсов",
      "number": true,
      "min": 1,
      "max": 100
    },
    {
      "label": "Тип объекта",
      "placeholder": "Дом, фасад"
    }
  ],
  "styling": [
    {
      "label": "Цель и бюджет",
      "placeholder": "Повседневный гардероб"
    }
  ],
  "fashion_design": [
    {
      "label": "Тип изделия и стиль",
      "placeholder": "Платье, коллекция"
    }
  ],
  "pattern": [
    {
      "label": "Тип изделия и размеры",
      "placeholder": "Брюки, размеры 42–48"
    }
  ],
  "other": [
    {
      "label": "Что важно учесть?",
      "placeholder": "Любые дополнительные требования"
    }
  ]
};
