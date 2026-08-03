import type { ConfigFieldHelpMeta } from "./TweakpaneFieldHelp";
import type { ConfigDescriptionItem } from "./TweakpaneTools";

export const PROJECT_RUNTIME_SOURCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Source",
        label: "Источник runtime",
        fieldHelp: false,
        desc: "Показывает режим применения готового source/build, предоставленный host capability. TP-меню не запускает компиляцию и не владеет transport или reload policy host-приложения.",
        bullets: [
            "AUTO применяет наблюдаемую успешную dev-сборку автоматически.",
            "LOCKED оставляет готовую сборку до ручного применения.",
            "SITE LIVE означает, что источником и политикой применения владеет site/launcher host.",
        ],
    },
];

export const PROJECT_RUNTIME_SOURCE_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    status: {
        name: "status",
        label: "Состояние source",
        desc: "Нормализованный статус host capability: подключение, сборка, готовность, ожидающее применение или ошибка.",
    },
};

export const BASE_TOOLS_INFO: ConfigDescriptionItem[] = [
    {
        name: "Tools",
        label: "Инструменты проекта",
        fieldHelp: false,
        desc: "Общие диагностические и служебные действия TP-меню. Они не создают второй project config и не запускают dev-server.",
        bullets: [
            "Performance monitor показывает FPS, frame time, память и renderer counters только когда включён.",
            "Copy/Save/Import/Export Project JSON работают с текущими настройками через host contracts.",
            "Fullscreen меняет только режим текущей страницы; очистка данных доступна только когда host явно передал capability.",
        ],
    },
];

export const BASE_TOOLS_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    enabled: {
        name: "enabled",
        label: "Монитор производительности",
        desc: "Показывает или скрывает диагностический HUD FPS, frame time, memory и renderer counters.",
    },
    fps: {
        name: "fps",
        label: "Кадры в секунду",
        desc: "Сглаженная оценка частоты кадров по текущему frame time.",
    },
    frameMs: {
        name: "frameMs",
        label: "Время кадра",
        desc: "Сглаженная длительность одного кадра в миллисекундах.",
    },
};

export const PROJECT_SAVES_INFO: ConfigDescriptionItem[] = [
    {
        name: "Project Saves",
        label: "Варианты настроек",
        fieldHelp: false,
        desc: "Показывает JSON-варианты из каталога, предоставленного host-приложением. Load применяет вариант через optional preset-transition runtime.",
        bullets: [
            "Физические варианты проецируются компактными кнопками в заголовке Pane; активной отмечается реально загруженная версия.",
            "Copy current копирует переносимый snapshot без layout Tweakpane.",
            "Import сначала разбирает JSON и только затем передаёт значение host callback; без callback импорт отсутствует.",
            "Export всегда скачивает текущий переносимый snapshot как JSON-файл.",
        ],
    },
];

export const PROJECT_SAVES_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    selected: {
        name: "selected",
        label: "Выбранный вариант",
        desc: "Вариант из host-каталога, который будет применён кнопкой Load selected.",
    },
    current: {
        name: "current",
        label: "Загруженный вариант",
        desc: "Последний вариант, применённый в этой вкладке; ручные изменения после загрузки остаются рабочим состоянием.",
    },
};
