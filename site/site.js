(function () {
  "use strict";

  var STORAGE_KEY = "mrga_lang";

  var translations = {
    en: {
      skip: "Skip to content",
      navAria: "Primary navigation",
      brandAria: "MRGA home",
      navFeatures: "Features",
      navAll: "Full list",
      navBuilds: "Download",
      navInstall: "Install",
      navFaq: "FAQ",
      navDownload: "Download",
      navMenu: "Menu",
      navClose: "Close",
      langAria: "Language",
      iconAlt: "MRGA app icon",
      heroTitle: "Misha's Reddit Great Again.",
      heroLede: "Fast desktop Reddit client built on old.reddit.com. Clean three-column reading, keyboard navigation, video with sound, low memory usage, and none of the clutter of the modern web app.",
      dlMacPrimary: "Download for macOS",
      dlWinPrimary: "Download for Windows",
      dlLinuxPrimary: "Download for Linux",
      allDownloads: "All downloads",
      heroNote: "Free open-source client (MIT), not affiliated with Reddit. Checksums are published with every release.",
      viewSource: "Source on GitHub",
      previewAlt: "MRGA interface with sidebar, feed, and open post on one screen",
      previewCap: "Sidebar, feed, and open thread on one screen",
      featuresTitle: "What MRGA changes",
      featuresSub: "Clean layout, fast loading, and comfortable keyboard reading on both older laptops and large displays.",
      hl1Title: "Three columns on one screen",
      hl1Text: "Read posts and comments on the right without losing your place in the feed. Hide the sidebar with Cmd/Ctrl+B or expand the thread with Cmd/Ctrl+\\.",
      hl2Title: "Classic Reddit speed, modern look",
      hl2Text: "Uses classic old.reddit.com data instead of the heavy new website. Sign in once with your regular account, with no setup or extra keys.",
      hl3Title: "Smooth media, video, and GIFs",
      hl3Text: "Images load without jumping the page. Reddit videos and crossposts play with sound, and RedGIFs links open directly inside the app.",
      hl4Title: "Clean, private, and light on memory",
      hl4Text: "Blocks Reddit ads and trackers automatically, keeps everything on your computer, and stays responsive even on older hardware.",
      allTitle: "Everything included",
      allSub: "Full feature set and real-world resource usage in MRGA v{version}.",
      grpReading: "Reading and Navigation",
      grpMedia: "Media and Inbox",
      grpPerf: "Lightweight by design",
      grpSec: "Privacy and Reliability",
      badgeDefault: "Core",
      badgeNew: "With audio",
      badgeIdle: "Idle memory",
      sSplitT: "Split-pane reading",
      sSplitD: "Resize the sidebar, feed, and post pane to fit your screen; your layout is remembered automatically.",
      sHistT: "Back navigation",
      sHistD: "Open any subreddit from a post or search and jump right back with the Back button, keyboard shortcut, or mouse Back button.",
      sSearchT: "Quick search, links, and custom feeds",
      sSearchD: "Press Cmd/Ctrl+K or / to find subreddits, users, and posts, or paste any Reddit link to open it inside MRGA.",
      sFiltersT: "Mute filters, read state, and profiles",
      sFiltersD: "Dim posts you opened, hide posts with H, mute subreddits, domains, keywords, or flairs, and browse user profiles right in the app.",
      sCopyT: "Comment tools and post composer",
      sCopyD: "Search inside threads with Cmd/Ctrl+F, jump between branches, load more replies, preview Markdown, edit your comments, and publish new posts with flairs.",
      sVideoT: "Video with sound",
      sVideoD: "Built-in player plays Reddit videos with audio, supports crossposts, and lets you scrub, choose autoplay, or toggle fullscreen smoothly.",
      sRedgifsT: "Zoom, copy, save, and RedGIFs",
      sRedgifsD: "Zoom and pan photos up to 4x, copy or save images and videos in one click, and play RedGIFs clips and GIFs smoothly.",
      sInboxT: "Inbox and replies",
      sInboxD: "Accurate unread counter, All and Unread filters, mark-as-read actions, and quick replies without leaving the app.",
      sThemeT: "Themes and text size",
      sThemeD: "Choose dark or light mode, compact or cozy feed rows, and adjust the text size to your liking.",
      sRamD: "Typical memory usage while open and signed in.",
      sCpuD: "Minimal background processor load; videos stop decoding as soon as you close a post.",
      sRssD: "Total memory footprint including the app engine and capped 80 MB disk cache.",
      sScaleT: "HD to 4K screens",
      sScaleD: "Crisp layout and comfortable proportions from 1280x800 laptops to 4K monitors.",
      sSandboxT: "Isolated app window",
      sSandboxD: "Runs in a restricted desktop environment with unnecessary browser permissions disabled by default.",
      sFilterT: "Built-in ad and tracker blocker",
      sFilterD: "Cuts Reddit ads and tracking requests automatically before they load.",
      sBoundsT: "Built to stay stable",
      sBoundsD: "Recovers gracefully if a single post fails to load and prevents duplicate windows from opening.",
      sLocalT: "Everything stays on your device",
      sLocalD: "Your login session and preferences are saved locally on your computer. No analytics or third-party servers.",
      buildsTitle: "Download MRGA v{version}",
      buildsSub: "Ready-to-run installers from GitHub Releases with SHA-256 verification sums.",
      buildMacTag: "Apple Silicon and Intel",
      buildMacDesc: "Separate downloads for Apple Silicon and Intel processors.",
      bm1: "Apple Silicon: DMG or ZIP archive",
      bm2: "Intel: DMG or ZIP archive",
      bm3: "Drag to Applications and launch",
      dlArmDmg: "arm64 DMG",
      buildWinTag: "64-bit desktop",
      buildWinDesc: "Standard installer or single-file portable version with no setup required.",
      bw1: "Installer with Start Menu shortcut",
      bw2: "Portable version for USB or quick trial",
      bw3: "Clean removal with no background services",
      dlWinSetup: "Installer (.exe)",
      dlWinPort: "Portable (.exe)",
      buildLinuxTag: "x86_64 desktop",
      buildLinuxDesc: "Universal AppImage or .deb package for Debian and Ubuntu.",
      bl1: "AppImage runs directly after chmod +x",
      bl2: ".deb package for Debian, Ubuntu, and Mint",
      bl3: "Keeps login session across updates",
      checksumLabel: "Verify SHA-256 checksum after downloading",
      copyBtn: "Copy",
      copiedBtn: "Copied",
      installTitle: "Installation",
      step1Title: "macOS (first launch)",
      step1Text: "Move MRGA.app to Applications. If Gatekeeper blocks the first launch because the app is unsigned, run this command once:",
      step2Title: "Windows (SmartScreen)",
      step2Text: "Run the installer or portable file. If SmartScreen shows a warning for an unsigned app, choose More info and Run anyway after checking SHA-256.",
      step3Title: "Linux (AppImage or .deb)",
      step3Text: "Install the .deb with apt or mark the AppImage executable and run it directly:",
      faqTitle: "FAQ",
      faqSub: "Short answers about accounts, privacy, builds, and updates.",
      faq1Q: "Do I need a Reddit API key?",
      faq1A: "No. Sign in with your regular Reddit account directly inside the app; no developer registration or keys are needed.",
      faq2Q: "Why does the system warn about an unsigned app?",
      faq2A: "Current releases ship without paid developer signing certificates. Every release includes SHA256SUMS.txt so you can verify your download.",
      faq3Q: "Does MRGA collect data or send it to third-party servers?",
      faq3A: "No. There is no tracking or separate server. MRGA connects only to Reddit and the media hosts referenced by the posts you open.",
      faq4Q: "Will updating log me out?",
      faq4A: "No. Your login session and settings are stored locally on your computer and stay intact when you update.",
      faq5Q: "Do Reddit videos and GIFs play with sound?",
      faq5A: "Yes. Reddit videos, crossposts, and RedGIFs clips play with sound right inside the post when an audio track is available.",
      disclaimerTitle: "Notice",
      disc1: "MRGA is an independent MIT-licensed desktop client and is not affiliated with Reddit, Inc.",
      disc2: "All installers are provided as-is without warranty from GitHub Releases. Verify SHA-256 checksums before running downloaded files.",
      footerProject: "Project links",
      footerGithub: "GitHub",
      footerReleases: "Releases",
      footerChangelog: "Changelog",
      footerSecurity: "Security",
      footerLicense: "MIT License"
    },
    ru: {
      skip: "Перейти к содержимому",
      navAria: "Основная навигация",
      brandAria: "Главная MRGA",
      navFeatures: "Возможности",
      navAll: "Полный список",
      navBuilds: "Скачать",
      navInstall: "Установка",
      navFaq: "Вопросы",
      navDownload: "Скачать",
      navMenu: "Меню",
      navClose: "Закрыть",
      langAria: "Язык",
      iconAlt: "Иконка приложения MRGA",
      heroTitle: "Misha's Reddit Great Again.",
      heroLede: "Быстрый и легкий десктопный клиент для Reddit на базе old.reddit.com. Удобное чтение в три колонки, управление с клавиатуры, видео со звуком, низкий расход памяти и ничего лишнего.",
      dlMacPrimary: "Скачать для macOS",
      dlWinPrimary: "Скачать для Windows",
      dlLinuxPrimary: "Скачать для Linux",
      allDownloads: "Все сборки",
      heroNote: "Бесплатный клиент с открытым исходным кодом (MIT), не связан с Reddit. Для каждого релиза публикуются контрольные суммы.",
      viewSource: "Исходный код на GitHub",
      previewAlt: "Интерфейс MRGA с сайдбаром, лентой и открытым постом на одном экране",
      previewCap: "Сайдбар, лента и открытый пост на одном экране",
      featuresTitle: "Что меняет MRGA",
      featuresSub: "Спокойный интерфейс, быстрая загрузка и удобное чтение с клавиатуры как на старых ноутбуках, так и на больших экранах.",
      hl1Title: "Три колонки на одном экране",
      hl1Text: "Открывайте посты и комментарии справа, не теряя место в ленте. Боковое меню скрывается по Cmd/Ctrl+B, а пост разворачивается на всю ширину по Cmd/Ctrl+\\.",
      hl2Title: "Скорость классического Reddit",
      hl2Text: "Работает поверх легкого old.reddit.com вместо перегруженного нового сайта. Достаточно один раз войти в обычный аккаунт без лишних настроек.",
      hl3Title: "Фото, видео со звуком и GIF",
      hl3Text: "Картинки не дергают страницу при загрузке. Видео Reddit и кросспосты играют со звуком, а ролики RedGIFs и гифки открываются прямо в посте.",
      hl4Title: "Без рекламы, трекеров и тормозов",
      hl4Text: "Реклама и трекеры Reddit блокируются автоматически, данные не уходят на сторонние серверы, а приложение почти не нагружает компьютер.",
      allTitle: "Что внутри",
      allSub: "Полный список возможностей и реальный расход ресурсов в MRGA v{version}.",
      grpReading: "Чтение и навигация",
      grpMedia: "Медиа и сообщения",
      grpPerf: "Экономный расход ресурсов",
      grpSec: "Приватность и надежность",
      badgeDefault: "Основа",
      badgeNew: "Со звуком",
      badgeIdle: "В простое",
      sSplitT: "Чтение в три колонки",
      sSplitD: "Ширина бокового меню, ленты и поста настраивается перетаскиванием и сохраняется между запусками.",
      sHistT: "Возврат назад по ленте",
      sHistD: "Переходите в любой сабреддит из поста или поиска и возвращайтесь назад кнопкой Назад, горячей клавишей или боковой кнопкой мыши.",
      sSearchT: "Быстрый поиск, ссылки и подборки",
      sSearchD: "Нажмите Cmd/Ctrl+K или /, чтобы найти сабреддит, пользователя или пост, либо вставьте ссылку Reddit и откройте ее прямо в MRGA.",
      sFiltersT: "Фильтры, прочитанное и профили",
      sFiltersD: "Открытые посты приглушаются, лишние скрываются клавишей H. Можно скрыть сабреддиты, домены, слова и флейры и смотреть профили авторов.",
      sCopyT: "Комментарии и создание постов",
      sCopyD: "Поиск по комментариям через Cmd/Ctrl+F, переход по веткам, подгрузка ответов, предпросмотр разметки, правка своих ответов и публикация постов.",
      sVideoT: "Видео со звуком",
      sVideoD: "Встроенный плеер воспроизводит видео Reddit со звуком, понимает кросспосты и позволяет выбрать автозапуск или запуск по клику.",
      sRedgifsT: "Увеличение, сохранение и RedGIFs",
      sRedgifsD: "Приближайте фото до 4x, копируйте и сохраняйте картинки и видео в один клик, смотрите ролики RedGIFs и GIF прямо в посте.",
      sInboxT: "Входящие и личные сообщения",
      sInboxD: "Точный счетчик непрочитанных, фильтры Все и Непрочитанные, отметка о прочтении и быстрый ответ прямо в приложении.",
      sThemeT: "Темы и размер шрифта",
      sThemeD: "Темная и светлая темы, компактная или свободная лента и плавная настройка размера текста.",
      sRamD: "Обычный расход оперативной памяти, пока приложение открыто.",
      sCpuD: "Минимальная нагрузка на процессор в простое; видео сразу освобождает ресурсы при закрытии поста.",
      sRssD: "Общий объем памяти вместе со встроенным движком и кэшем до 80 МБ.",
      sScaleT: "Экраны от HD до 4K",
      sScaleD: "Аккуратный масштаб и удобные пропорции от небольших ноутбуков до мониторов 4K.",
      sSandboxT: "Изолированное окно",
      sSandboxD: "Работает в защищенной среде, где лишние разрешения и доступ к системе отключены по умолчанию.",
      sFilterT: "Блокировка рекламы и трекеров",
      sFilterD: "Автоматически отсекает рекламу и трекеры Reddit еще до загрузки.",
      sBoundsT: "Защита от сбоев",
      sBoundsD: "Ошибка в одном посте не роняет приложение целиком, а повторный запуск просто возвращает к открытому окну.",
      sLocalT: "Все данные только у вас",
      sLocalD: "Сессия входа и настройки хранятся только на вашем компьютере. Никакой аналитики и сторонних серверов.",
      buildsTitle: "Скачать MRGA v{version}",
      buildsSub: "Готовые установщики из GitHub Releases с контрольными суммами SHA-256.",
      buildMacTag: "Apple Silicon и Intel",
      buildMacDesc: "Отдельные сборки для процессоров Apple Silicon и Intel.",
      bm1: "Apple Silicon: DMG или ZIP-архив",
      bm2: "Intel: DMG или ZIP-архив",
      bm3: "Перетащите в Программы и запускайте",
      dlArmDmg: "arm64 DMG",
      buildWinTag: "64-битный ПК",
      buildWinDesc: "Обычный установщик или портативная версия без установки.",
      bw1: "Установщик с ярлыком в меню Пуск",
      bw2: "Portable-версия для флешки или проверки",
      bw3: "Чистое удаление без фоновых служб",
      dlWinSetup: "Установщик (.exe)",
      dlWinPort: "Portable (.exe)",
      buildLinuxTag: "x86_64 Linux",
      buildLinuxDesc: "Универсальный AppImage или пакет .deb для Debian и Ubuntu.",
      bl1: "AppImage запускается после chmod +x",
      bl2: ".deb для Debian, Ubuntu и Linux Mint",
      bl3: "Сохраняет вход при обновлении",
      checksumLabel: "Проверьте контрольную сумму SHA-256 после скачивания",
      copyBtn: "Копировать",
      copiedBtn: "Скопировано",
      installTitle: "Установка",
      step1Title: "macOS (первый запуск)",
      step1Text: "Перетащите MRGA.app в Программы. Если Gatekeeper заблокирует первый запуск неподписанного приложения, выполните команду один раз:",
      step2Title: "Windows (SmartScreen)",
      step2Text: "Запустите установщик или portable-файл. Если SmartScreen предупредит о неподписанном приложении, нажмите Подробнее и Выполнить в любом случае после сверки SHA-256.",
      step3Title: "Linux (AppImage или .deb)",
      step3Text: "Установите .deb через apt либо сделайте AppImage исполняемым и запустите напрямую:",
      faqTitle: "Вопросы и ответы",
      faqSub: "Коротко об аккаунтах, приватности, сборках и обновлениях.",
      faq1Q: "Нужен ли API-ключ Reddit?",
      faq1A: "Нет. Вход выполняется с обычным аккаунтом Reddit прямо в приложении, регистрация разработчика и ключи не нужны.",
      faq2Q: "Почему система предупреждает о неподписанном приложении?",
      faq2A: "Текущие релизы выходят без платных сертификатов подписи. В каждом релизе есть файл SHA256SUMS.txt для проверки скачанного файла.",
      faq3Q: "Собирает ли MRGA данные и отправляет ли их на сторонние серверы?",
      faq3A: "Нет. В приложении нет трекинга и отдельного сервера. MRGA обращается только к Reddit и к сайтам медиа из открываемых постов.",
      faq4Q: "Сбросится ли вход при обновлении?",
      faq4A: "Нет. Сессия входа и настройки хранятся локально на вашем компьютере и сохраняются после обновления.",
      faq5Q: "Работают ли видео Reddit и GIF со звуком?",
      faq5A: "Да. Видео Reddit, кросспосты и ролики RedGIFs играют со звуком прямо в посте, если в ролике есть аудиодорожка.",
      disclaimerTitle: "Примечание",
      disc1: "MRGA является независимым клиентом под лицензией MIT и не связан с Reddit, Inc.",
      disc2: "Все установщики предоставляются как есть из GitHub Releases. Проверяйте контрольные суммы SHA-256 перед запуском скачанных файлов.",
      footerProject: "Ссылки проекта",
      footerGithub: "GitHub",
      footerReleases: "Релизы",
      footerChangelog: "Изменения",
      footerSecurity: "Безопасность",
      footerLicense: "Лицензия MIT"
    }
  };

  var version = document.documentElement.getAttribute("data-version") || "1.1.15";
  var currentLang = document.documentElement.lang === "ru" ? "ru" : "en";

  function t(key) {
    var dict = translations[currentLang] || translations.en;
    var raw = dict[key] !== undefined ? dict[key] : translations.en[key];
    return typeof raw === "string" ? raw.replace(/\{version\}/g, version) : "";
  }

  function applyLanguage(lang, persist) {
    currentLang = lang === "ru" ? "ru" : "en";
    document.documentElement.lang = currentLang;

    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var key = el.getAttribute("data-i18n");
      if (key) el.textContent = t(key);
    });

    document.querySelectorAll("[data-i18n-aria-label]").forEach(function (el) {
      var key = el.getAttribute("data-i18n-aria-label");
      if (key) el.setAttribute("aria-label", t(key));
    });

    document.querySelectorAll("[data-i18n-alt]").forEach(function (el) {
      var key = el.getAttribute("data-i18n-alt");
      if (key) el.setAttribute("alt", t(key));
    });

    document.querySelectorAll("[data-lang-btn]").forEach(function (btn) {
      var isCurrent = btn.getAttribute("data-lang-btn") === currentLang;
      btn.setAttribute("aria-pressed", isCurrent ? "true" : "false");
    });

    document.querySelectorAll("[data-version-label]").forEach(function (el) {
      el.textContent = "v" + version;
    });

    var navToggle = document.querySelector("[data-nav-toggle]");
    var navLabel = document.querySelector(".nav-toggle-label");
    if (navToggle && navLabel) {
      var isOpen = navToggle.getAttribute("aria-expanded") === "true";
      navLabel.textContent = t(isOpen ? "navClose" : "navMenu");
    }

    if (persist) {
      try {
        window.localStorage.setItem(STORAGE_KEY, currentLang);
      } catch (_err) {
        // Ignore storage errors in restricted contexts.
      }
    }

    document.documentElement.classList.remove("i18n-boot");
  }

  function detectOS() {
    var ua = (navigator.userAgent || "").toLowerCase();
    var platform = ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "").toLowerCase();
    if (platform.indexOf("win") !== -1 || ua.indexOf("windows") !== -1) return "windows";
    if (platform.indexOf("linux") !== -1 || ua.indexOf("linux") !== -1) return "linux";
    return "macos";
  }

  function applyOSButtons() {
    var os = detectOS();
    document.querySelectorAll("[data-os]").forEach(function (el) {
      el.hidden = el.getAttribute("data-os") !== os;
    });
  }

  function bindLanguageButtons() {
    document.querySelectorAll("[data-lang-btn]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyLanguage(btn.getAttribute("data-lang-btn"), true);
      });
    });
  }

  function bindNavToggle() {
    var toggle = document.querySelector("[data-nav-toggle]");
    var links = document.querySelector("[data-nav-links]");
    var label = document.querySelector(".nav-toggle-label");
    if (!toggle || !links) return;

    function setOpen(open) {
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      links.classList.toggle("is-open", open);
      if (label) label.textContent = t(open ? "navClose" : "navMenu");
    }

    toggle.addEventListener("click", function (ev) {
      ev.stopPropagation();
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
    });

    links.querySelectorAll("[data-nav-link]").forEach(function (a) {
      a.addEventListener("click", function () {
        setOpen(false);
      });
    });

    document.addEventListener("click", function (ev) {
      if (links.classList.contains("is-open") && !links.contains(ev.target) && !toggle.contains(ev.target)) {
        setOpen(false);
      }
    });

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && links.classList.contains("is-open")) {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  function bindCopyButtons() {
    document.querySelectorAll("[data-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var text = btn.getAttribute("data-copy") || "";
        if (!text) return;

        function markCopied() {
          btn.classList.add("is-copied");
          btn.textContent = t("copiedBtn");
          window.setTimeout(function () {
            btn.classList.remove("is-copied");
            btn.textContent = t("copyBtn");
          }, 1800);
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(markCopied).catch(function () {
            fallbackCopy(text, markCopied);
          });
        } else {
          fallbackCopy(text, markCopied);
        }
      });
    });
  }

  function fallbackCopy(text, done) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      done();
    } catch (_err) {
      // Ignore copy failure when clipboard API is blocked.
    }
    document.body.removeChild(area);
  }

  applyOSButtons();
  applyLanguage(currentLang, false);
  bindLanguageButtons();
  bindNavToggle();
  bindCopyButtons();
})();
