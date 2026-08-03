import type { ConfigDescriptionItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const PARTICLE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Legacy particles",
        desc: "Старый visual-only слой частиц с локальным legacy-окном вокруг WorldField; отдельного streaming owner и пространственных стадий у него нет.",
        bullets: [
            "Изменение window size или count пересобирает один BufferGeometry при следующем обновлении.",
            "Выключение освобождает geometry и points; настройки остаются доступными и сохраняются отдельно для верхнего и нижнего слоя.",
        ],
        fieldHelp: false,
    },
    {
        name: "window size",
        label: "Размер legacy-окна",
        desc: "Нечётная ширина локального окна размещения вокруг WorldField; изменение вызывает отложенную пересборку geometry.",
        showInInfo: false,
    },
    {
        name: "count",
        desc: "Число GPU points в слое; большое значение увеличивает память geometry и стоимость vertex shader.",
        showInInfo: false,
    },
    {
        name: "size",
        desc: "Базовый размер point sprite до высотного и burst-масштабирования в shader.",
        showInInfo: false,
    },
    {
        name: "burst duration",
        label: "Длительность импульса",
        desc: "Время затухания запускаемого Hero burst; изменение сбрасывает текущий импульс.",
        showInInfo: false,
    },
    {
        name: "burst height",
        label: "Радиус фронта",
        desc: "Толщина движущегося фронта burst в shader, а не world-space высота слоя.",
        showInInfo: false,
    },
    {
        name: "cycle speed",
        label: "Скорость цикла",
        desc: "Скорость повторяющегося вертикального progress каждой частицы.",
        showInInfo: false,
    },
    {
        name: "travel height",
        label: "Высота движения",
        desc: "Амплитуда вертикального пути частицы относительно sampled surface.",
        showInInfo: false,
    },
    {
        name: "size ramp",
        label: "Порог роста",
        desc: "Доля progress, за которую point sprite набирает полный размер; ноль даёт почти мгновенный рост.",
        showInInfo: false,
    },
];
