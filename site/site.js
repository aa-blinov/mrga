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
      heroLede: "Lightweight open-source split-pane desktop Reddit client over old.reddit.com. Fast keyboard-first reading, low idle RAM, synchronized video and audio playback, and zero Shreddit bloat on macOS, Windows, and Linux.",
      dlMacPrimary: "Download for macOS",
      dlWinPrimary: "Download for Windows",
      dlLinuxPrimary: "Download for Linux",
      allDownloads: "All downloads",
      heroNote: "MIT licensed open-source client, not affiliated with Reddit. Current installers ship unsigned; SHA-256 checksums are published with every release.",
      viewSource: "Source on GitHub",
      previewAlt: "MRGA three-column split-pane interface in Obsidian Studio dark theme",
      previewCap: "Three-column split-pane desktop reader over old.reddit.com",
      featuresTitle: "Built for reading, not doomscrolling",
      featuresSub: "Every choice favors information density, predictable layout, and native desktop controls without sacrificing speed on older machines.",
      hl1Title: "Three-column split pane",
      hl1Text: "Keep your feed scroll position intact while reading threads, nested comments, and media side by side. Collapse the rail with Cmd/Ctrl+B or expand the reader with Cmd/Ctrl+\\.",
      hl2Title: "Authentic old.reddit.com data",
      hl2Text: "Structured JSON and HTML parsers replace heavy Shreddit hydration. Sign in once inside an isolated persist:mrga session with no custom API keys or third-party servers.",
      hl3Title: "Stable media, video, and RedGIFs",
      hl3Text: "Aspect-ratio placeholders stop layout shift. Reddit videos sync companion audio tracks, crossposts resolve media properly, and RedGIFs v2 plays with audio and fallback.",
      hl4Title: "Hardened defaults and low RAM",
      hl4Text: "Sandboxed renderer, single-file preloads, default-deny permissions, blocked webview tags, single-instance lock, and network-level ad and tracker filtering.",
      allTitle: "Capabilities and measured footprint",
      allSub: "Everything shipping in MRGA v{version}, measured live on macOS ARM64 for older laptops and multi-display desktops.",
      grpReading: "Reading and Navigation",
      grpMedia: "Media and Inbox",
      grpPerf: "Measured Footprint",
      grpSec: "Security and Stability",
      badgeDefault: "Core workflow",
      badgeNew: "Updated in v{version}",
      badgeMac: "macOS ARM64",
      sSplitT: "Split-Pane Reader",
      sSplitD: "Sidebar, feed, and thread panes resize smoothly with splitter persistence and separate active-post and keyboard-cursor highlights.",
      sHistT: "Feed Back History",
      sHistD: "Drill into subreddits from posts, Quick Switcher, or search and jump straight back with the Back button, Cmd+[ / Alt+Left, or mouse Back. Sidebar clicks reset to root.",
      sSearchT: "Live Search and Custom Feeds",
      sSearchD: "Press Cmd/Ctrl+K or / for live subreddit autocomplete and direct post search. Create, edit, and delete multireddits directly in the sidebar.",
      sCopyT: "Clean Post Sharing",
      sCopyD: "One-click Copy link button copies the canonical reddit.com permalink with inline confirmation inside the thread header.",
      sVideoT: "Reddit Video with Audio",
      sVideoD: "Synchronized companion audio tracks for v.redd.it (CMAF/DASH), custom player controls, and recursive crosspost media parsing.",
      sRedgifsT: "RedGIFs and GIFs",
      sRedgifsD: "Resolves RedGIFs v2 video with audio and Reddit fallback, plus smooth inline MP4 GIF variants and comment GIF previews.",
      sInboxT: "Inbox and Private Messages",
      sInboxD: "Accurate unread badge counts, All and Unread filters, mark-read actions, Markdown rendering, and a built-in reply form.",
      sThemeT: "Themes and Font Scaling",
      sThemeD: "Switch between Obsidian Studio (dark) and Editorial Paper (light), Compact or Cozy feed density, and continuous font scaling.",
      sRamD: "Idle physical memory measured live with authenticated session open.",
      sCpuD: "Idle CPU usage across main and renderer processes with active decoders torn down on unmount.",
      sRssD: "Total resident set size with capped feed lists, batched comments, and bounded 80 MB disk cache.",
      sScaleT: "HD to 4K Scaling",
      sScaleD: "Verified responsive layout and sidebar width math from 1280x800 up to 3840x2160.",
      sSandboxT: "Sandboxed Electron Shell",
      sSandboxD: "Isolated renderer context, single-file preloads, default-deny permissions, blocked webview tags, and disabled arbitrary loads on macOS.",
      sFilterT: "Network Ad and Tracker Filter",
      sFilterD: "Cancels Reddit ad and telemetry endpoints at the Electron session layer with zero external proxy.",
      sBoundsT: "Error Boundaries and Crash Guards",
      sBoundsD: "App and thread-pane React error boundaries plus bounded renderer reload, unresponsive recovery, and single-instance locking.",
      sLocalT: "Local Session Only",
      sLocalD: "Cookies stay inside persist:mrga and preferences stay in local settings.json. No analytics or maintainer backend exists.",
      buildsTitle: "Download MRGA v{version}",
      buildsSub: "Prebuilt cross-platform installers from GitHub Releases with SHA-256 verification sums.",
      buildMacTag: "Apple Silicon and Intel",
      buildMacDesc: "Ad-hoc signed separate bundles for Apple Silicon (arm64) and Intel (x64).",
      bm1: "Apple Silicon: DMG or ZIP archive",
      bm2: "Intel: DMG or ZIP archive",
      bm3: "Passes local codesign verification",
      dlArmDmg: "arm64 DMG",
      buildWinTag: "64-bit desktop",
      buildWinDesc: "Standard NSIS desktop installer or single-file portable executable with zero setup.",
      bw1: "NSIS installer with Start Menu shortcut",
      bw2: "Portable executable for USB or testing",
      bw3: "Clean uninstall without stray background services",
      dlWinSetup: "Installer (.exe)",
      dlWinPort: "Portable (.exe)",
      buildLinuxTag: "x86_64 desktop",
      buildLinuxDesc: "Distribution-agnostic AppImage or Debian/Ubuntu package ready for desktop launchers.",
      bl1: "AppImage runs directly after chmod +x",
      bl2: ".deb package for Debian, Ubuntu, and Mint",
      bl3: "Same isolated persist:mrga session layout",
      checksumLabel: "Verify SHA-256 checksum after downloading",
      copyBtn: "Copy",
      copiedBtn: "Copied",
      installTitle: "Installation",
      step1Title: "macOS (first launch)",
      step1Text: "Move MRGA.app to Applications. Because the release ships unsigned without an Apple Developer ID, clear the quarantine attribute if Gatekeeper blocks it:",
      step2Title: "Windows (SmartScreen)",
      step2Text: "Run the NSIS installer or portable executable. If SmartScreen shows a warning for an unsigned binary, select More info and Run anyway after checking SHA-256.",
      step3Title: "Linux (AppImage or .deb)",
      step3Text: "Install the .deb with apt or mark the AppImage executable and run it directly:",
      faqTitle: "FAQ",
      faqSub: "Short answers about accounts, privacy, builds, and updates.",
      faq1Q: "Do I need a Reddit API key?",
      faq1A: "No. MRGA uses your normal authenticated old.reddit.com session inside an isolated persist:mrga cookie store, so no developer API registration is required.",
      faq2Q: "Why does macOS or Windows show an unsigned warning?",
      faq2A: "Current installers ship unsigned without paid Apple Developer ID or Windows EV certificates. macOS bundles are ad-hoc signed locally and every release includes SHA256SUMS.txt so you can verify integrity.",
      faq3Q: "Does MRGA collect telemetry or send data to any third-party server?",
      faq3A: "No. There is no maintainer backend or analytics SDK. MRGA only talks to Reddit, RedGIFs when you open a RedGIFs link, and the media hosts referenced by posts you view.",
      faq4Q: "Will updating log me out?",
      faq4A: "No. Your authenticated session cookies and preferences live in the OS userData directory under mrga, preserved across app upgrades.",
      faq5Q: "Do Reddit videos and GIFs play with sound?",
      faq5A: "Yes. v.redd.it videos synchronize companion CMAF/DASH audio tracks when present, crossposts resolve embedded media, and RedGIFs v2 resolves audio streams with automatic fallback.",
      disclaimerTitle: "Notice",
      disc1: "MRGA is an independent MIT-licensed desktop client and is not affiliated with Reddit, Inc.",
      disc2: "All installers are provided as-is without warranty from GitHub Releases. Verify SHA-256 checksums before running downloaded binaries.",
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
      heroLede: "Легкий open-source десктоп-клиент Reddit с разделенными панелями поверх old.reddit.com. Быстрое чтение с клавиатуры, малое потребление памяти, синхронное видео со звуком и никакого мусора Shreddit на macOS, Windows и Linux.",
      dlMacPrimary: "Скачать для macOS",
      dlWinPrimary: "Скачать для Windows",
      dlLinuxPrimary: "Скачать для Linux",
      allDownloads: "Все сборки",
      heroNote: "Открытый клиент под лицензией MIT, не связан с Reddit. Текущие установщики без подписи; для каждого релиза публикуются контрольные суммы SHA-256.",
      viewSource: "Исходный код на GitHub",
      previewAlt: "Трехколоночный интерфейс MRGA в темной теме Obsidian Studio",
      previewCap: "Трехколоночный десктоп-клиент поверх old.reddit.com",
      featuresTitle: "Для чтения, а не думскроллинга",
      featuresSub: "Каждое решение нацелено на плотность информации, предсказуемую верстку и нативное управление без тормозов на слабых ПК.",
      hl1Title: "Три панели на одном экране",
      hl1Text: "Лента сохраняет позицию прокрутки, пока справа открыты тред, ветки комментариев и медиа. Боковое меню сворачивается через Cmd/Ctrl+B, режим чтения разворачивается через Cmd/Ctrl+\\.",
      hl2Title: "Настоящие данные old.reddit.com",
      hl2Text: "Структурированные JSON и HTML парсеры заменяют тяжелый Shreddit. Вход один раз в изолированной сессии persist:mrga без API-ключей и сторонних серверов.",
      hl3Title: "Стабильные медиа, видео и RedGIFs",
      hl3Text: "Контейнеры с пропорциями убирают скачки верстки. Видео Reddit синхронизирует аудиодорожку, кросспосты подтягивают медиа, а RedGIFs v2 играет со звуком и резервным вариантом.",
      hl4Title: "Безопасность и низкий расход RAM",
      hl4Text: "Песочница рендерера, однофайловые preload-скрипты, отказ от разрешений по умолчанию, блокировка webview, единый экземпляр приложения и фильтр рекламы и трекеров.",
      allTitle: "Возможности и измеренные показатели",
      allSub: "Все возможности MRGA v{version}, замеры выполнены вживую на macOS ARM64 с расчетом на старые ноутбуки и мониторы 4K.",
      grpReading: "Чтение и навигация",
      grpMedia: "Медиа и сообщения",
      grpPerf: "Ресурсы в простое",
      grpSec: "Безопасность и стабильность",
      badgeDefault: "Основа",
      badgeNew: "Обновлено в v{version}",
      badgeMac: "macOS ARM64",
      sSplitT: "Панельный просмотрщик",
      sSplitD: "Боковое меню, лента и тред плавно меняют ширину с сохранением настроек; активный пост и клавиатурный курсор подсвечиваются раздельно.",
      sHistT: "История возврата по ленте",
      sHistD: "Переходите в сабреддиты из постов, Quick Switcher или поиска и возвращайтесь назад кнопкой Back, Cmd+[ / Alt+Left или боковой кнопкой мыши. Клик в сайдбаре сбрасывает в корень.",
      sSearchT: "Живой поиск и кастомные фиды",
      sSearchD: "Cmd/Ctrl+K или / открывают автодополнение сабреддитов и поиск по постам. Создавайте, редактируйте и удаляйте мультиреддиты прямо в сайдбаре.",
      sCopyT: "Копирование ссылки на пост",
      sCopyD: "Кнопка копирования в шапке треда за один клик помещает каноническую ссылку reddit.com в буфер обмена.",
      sVideoT: "Видео Reddit со звуком",
      sVideoD: "Синхронизация отдельной аудиодорожки для v.redd.it (CMAF/DASH), собственный плеер и рекурсивный разбор медиа из кросспостов.",
      sRedgifsT: "RedGIFs и GIF",
      sRedgifsD: "Воспроизведение RedGIFs v2 со звуком и откатом на Reddit, плавные встроенные MP4-варианты GIF и превью GIF в комментариях.",
      sInboxT: "Входящие и личные сообщения",
      sInboxD: "Точный счетчик непрочитанных, фильтры All и Unread, отметка о прочтении, рендеринг Markdown и встроенная форма ответа.",
      sThemeT: "Темы и масштаб шрифта",
      sThemeD: "Переключение между Obsidian Studio (темная) и Editorial Paper (светлая), плотностью ленты Compact/Cozy и плавным масштабом шрифта.",
      sRamD: "Физическая память в простое с открытой авторизованной сессией.",
      sCpuD: "Нагрузка CPU в простое по main и renderer процессам; неактивные декодеры выгружаются сразу.",
      sRssD: "Резидентная память с ограничением списка постов, порционной загрузкой комментариев и дисковым кэшем до 80 МБ.",
      sScaleT: "Масштабирование от HD до 4K",
      sScaleD: "Проверенная адаптивная верстка и расчет ширины боковой панели от 1280x800 до 3840x2160.",
      sSandboxT: "Изолированная оболочка Electron",
      sSandboxD: "Песочница рендерера, однофайловые preload-скрипты, запрет лишних разрешений, блокировка webview и отключение произвольных загрузок на macOS.",
      sFilterT: "Сетевой фильтр рекламы и трекеров",
      sFilterD: "Отменяет рекламные и телеметрийные запросы Reddit на уровне сессии Electron без внешнего прокси.",
      sBoundsT: "Защита от сбоев",
      sBoundsD: "React ErrorBoundary для приложения и треда, ограниченная перезагрузка рендерера, восстановление после зависания и блокировка второго экземпляра.",
      sLocalT: "Только локальная сессия",
      sLocalD: "Cookies хранятся в persist:mrga, настройки в локальном settings.json. Аналитики и собственного бэкенда нет.",
      buildsTitle: "Скачать MRGA v{version}",
      buildsSub: "Готовые кроссплатформенные установщики из GitHub Releases с контрольными суммами SHA-256.",
      buildMacTag: "Apple Silicon и Intel",
      buildMacDesc: "Отдельные сборки с ad-hoc подписью для Apple Silicon (arm64) и Intel (x64).",
      bm1: "Apple Silicon: DMG или ZIP-архив",
      bm2: "Intel: DMG или ZIP-архив",
      bm3: "Проходит локальную проверку codesign",
      dlArmDmg: "arm64 DMG",
      buildWinTag: "64-битный ПК",
      buildWinDesc: "Классический установщик NSIS или портативный исполняемый файл без установки.",
      bw1: "NSIS-установщик с ярлыком в меню Пуск",
      bw2: "Portable-версия для флешки или проверки",
      bw3: "Чистое удаление без фоновых служб",
      dlWinSetup: "Установщик (.exe)",
      dlWinPort: "Portable (.exe)",
      buildLinuxTag: "x86_64 Linux",
      buildLinuxDesc: "Универсальный AppImage или пакет .deb для Debian и Ubuntu.",
      bl1: "AppImage запускается после chmod +x",
      bl2: ".deb для Debian, Ubuntu и Linux Mint",
      bl3: "Та же изолированная сессия persist:mrga",
      checksumLabel: "Проверьте контрольную сумму SHA-256 после скачивания",
      copyBtn: "Копировать",
      copiedBtn: "Скопировано",
      installTitle: "Установка",
      step1Title: "macOS (первый запуск)",
      step1Text: "Перетащите MRGA.app в Программы. Сборка не подписана Apple Developer ID, поэтому при блокировке Gatekeeper снимите карантин:",
      step2Title: "Windows (SmartScreen)",
      step2Text: "Запустите установщик NSIS или portable-файл. Если SmartScreen предупредит о неподписанном файле, нажмите Подробнее и Выполнить в любом случае после сверки SHA-256.",
      step3Title: "Linux (AppImage или .deb)",
      step3Text: "Установите .deb через apt либо сделайте AppImage исполняемым и запустите напрямую:",
      faqTitle: "Вопросы и ответы",
      faqSub: "Коротко об аккаунтах, приватности, сборках и обновлениях.",
      faq1Q: "Нужен ли API-ключ Reddit?",
      faq1A: "Нет. MRGA использует обычную авторизованную сессию old.reddit.com внутри изолированного хранилища persist:mrga, регистрация разработчика не нужна.",
      faq2Q: "Почему macOS или Windows предупреждают о неподписанном приложении?",
      faq2A: "Текущие установщики выходят без платных сертификатов Apple Developer ID и Windows EV. Сборки macOS подписаны локально ad-hoc, а в каждом релизе есть SHA256SUMS.txt для проверки целостности.",
      faq3Q: "Собирает ли MRGA телеметрию?",
      faq3A: "Нет. Собственного сервера и SDK аналитики нет. Приложение обращается только к Reddit, RedGIFs при открытии таких ссылок и хостам медиа из просматриваемых постов.",
      faq4Q: "Сбросится ли вход при обновлении?",
      faq4A: "Нет. Cookies сессии и настройки хранятся в системном каталоге userData/mrga и сохраняются между обновлениями.",
      faq5Q: "Работают ли видео Reddit и GIF со звуком?",
      faq5A: "Да. Видео v.redd.it синхронизируют аудиодорожки CMAF/DASH, кросспосты подтягивают вложенное медиа, а RedGIFs v2 проигрывает видео со звуком и автоматическим резервным вариантом.",
      disclaimerTitle: "Примечание",
      disc1: "MRGA является независимым клиентом под лицензией MIT и не связан с Reddit, Inc.",
      disc2: "Все установщики предоставляются как есть из GitHub Releases. Проверяйте контрольные суммы SHA-256 перед запуском.",
      footerProject: "Ссылки проекта",
      footerGithub: "GitHub",
      footerReleases: "Релизы",
      footerChangelog: "Изменения",
      footerSecurity: "Безопасность",
      footerLicense: "Лицензия MIT"
    }
  };

  var version = document.documentElement.getAttribute("data-version") || "1.0.2";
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
