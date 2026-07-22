const REASON_TRANSLATIONS: Readonly<Record<string, string>> = {
    "MorphMesh surface is disabled": "Поверхность MorphMesh выключена.",
    "MorphMesh environment is disabled": "Окружение MorphMesh выключено.",
    "Surface Objects are disabled": "Surface Objects выключены.",
    "Surface Objects are hidden by Vertical LOD (off)": "Surface Objects скрыты Vertical LOD (режим Off).",
    "Surface Objects vertical detail has faded to zero": "Вертикальная детализация Surface Objects уменьшилась до нуля.",
    "Morph scatter runtime has not updated yet": "Runtime Surface Objects ещё не опубликовал обновление.",
    "WorldField data is disabled": "Данные WorldField выключены.",
    "WorldField authored grid is unavailable": "Authored-решётка WorldField недоступна.",
    "WorldField has no active scatter chunks": "В WorldField нет активных scatter-чанков.",
    "No Surface Object population is enabled": "Не включена ни одна популяция Surface Objects.",
    "Scatter chunk records have not been prepared yet": "Records scatter-чанков ещё не подготовлены.",
    "Scatter records contain no accepted instances": "Scatter records не содержат принятых instances.",
    "Surface carrier meshes have not been prepared yet": "Несущие mesh поверхности ещё не подготовлены.",
    "Surface display is hidden or opacity is zero": "Отображение поверхности скрыто либо opacity равно нулю.",
    "MorphMesh surface has not published a frame yet": "Поверхность MorphMesh ещё не опубликовала кадр.",
    "Schematic source is unavailable": "Источник Schematic недоступен.",
    "Schematic representation host is not attached": "Host представления Schematic не подключён.",
    "Surface Objects schematic representation host is not attached": "Host Schematic для Surface Objects не подключён.",
    "World Map schematic host is not attached": "Host Schematic карты мира не подключён.",
    "World Map host disposed": "Host карты мира освобождён.",
    "Grass layer is disabled": "Слой Grass выключен.",
    "Grass world port is not attached": "World-порт Grass не подключён.",
    "No blade instances are allocated yet": "Instances травинок ещё не выделены.",
    "N / M / F layout is disabled (Center / Outer)": "Раскладка Near/Mid/Far выключена: используется Center/Outer.",
    "Tree layer is disabled": "Слой Trees выключен.",
    "TreeChunkLodRenderer is disabled": "TreeChunkLodRenderer выключен.",
    "Tree budget is zero": "Бюджет Trees равен нулю.",
    "No retained tree records in the current window": "В текущем окне нет retained records Trees.",
    "Retained tree records are waiting for GLTF assets": "Retained records Trees ожидают GLTF assets.",
    "Legacy Far Proxy is disabled (far_proxy_enabled=false)": "Legacy Far Proxy выключен (far_proxy_enabled=false).",
    "No retained tree records for Legacy Far Proxy": "Нет retained records Trees для Legacy Far Proxy.",
    "No retained tree records to project": "Нет retained records Trees для проекции.",
    "World Wind is disabled": "World Wind выключен.",
    "Wind Particles production layer is disabled": "Production-слой Wind Particles выключен.",
    "Region Grid is unavailable while Legacy Slab layout is selected": "Region Grid недоступна, пока выбрана Legacy Slab layout.",
    "Particle consumer is Off/Local or its World Wind blend is zero": "Consumer частиц находится в Off/Local либо его World Wind blend равен нулю.",
    "Wind Particles opacity is zero": "Opacity Wind Particles равно нулю.",
    "No active Ground/Mid/Sky region cells are resident": "Нет resident-ячеек активных регионов Ground/Mid/Sky.",
    "Packed Region Grid particle pool has no active samples": "В packed pool Region Grid нет активных samples.",
    "WorldWindParticleRenderer is not visible yet": "WorldWindParticleRenderer ещё не видим.",
    "No enabled Ground/Mid/Sky region is available to trace": "Нет включённого региона Ground/Mid/Sky для trace.",
    "IslandField is disabled": "IslandField выключен.",
    "CloudField is disabled": "CloudField выключен.",
    "Map schematic source is unavailable": "Источник Map Schematic недоступен.",
    "Owner schematic stage is unavailable": "Стадия Schematic владельца недоступна.",
    "Owner did not publish Simplified runtime evidence": "Владелец не опубликовал runtime-свидетельство стадии Simplified.",
};

const EVIDENCE_TRANSLATIONS: Readonly<Record<string, string>> = {
    "MorphMesh surface sector meshes": "Mesh секторов поверхности MorphMesh.",
    "The same sectors with Mid/Far segment resolutions": "Те же секторы с разрешением сегментов Mid/Far.",
    "MorphMeshMapProjectionAdapter samples WorldField without PBR": "MorphMeshMapProjectionAdapter семплирует WorldField без PBR.",
    "ChunkRecord meshes: THREE.InstancedMesh rocks and shrub/cover card batches; current carrier is not GLTF": "ChunkRecord meshes: THREE.InstancedMesh камней и batches карточек shrubs/cover; текущий carrier не использует GLTF.",
    "Near uses detail-1 rocks and crossed cards; Mid/Purple reuse detail-0 rocks and single cards with stable record transforms": "Near использует камни detail-1 и crossed cards; Mid/Purple повторно используют detail-0 и single cards со стабильными transforms records.",
    "Retained record points or the same density/slope candidate sampler without geometry, materials or textures": "Retained points либо тот же sampler кандидатов density/slope без geometry, materials и textures.",
    "Instanced blade tiles (legacy window or camera tiles) over the shared WorldField uniforms": "Instanced tiles травинок поверх общих uniforms WorldField.",
    "The same canonical root prefix at lower Mid/Far per-chunk budgets with alpha coverage blend": "Тот же canonical root prefix с уменьшенными Mid/Far per-chunk budgets и alpha coverage blend.",
    "GrassDensityField.sample CPU compaction over the shared window; no second texture, no shader path": "CPU-компактация GrassDensityField.sample по общему окну; без второй texture и второго shader path.",
    "TreeChunkLodRenderer resolves TreeAssetModel.lods[tier] ?? model.gltf; legacy models alias one GLTF across all three tiers": "TreeChunkLodRenderer разрешает TreeAssetModel.lods[tier] ?? model.gltf; legacy-модели используют один GLTF для трёх tiers.",
    "Existing retained tree records rendered by the owner-managed instanced low-poly Far proxy": "Существующие retained records Trees рисуются owner-managed instanced low-poly Far proxy.",
    "TreeChunkLodRenderer.forEachSchematicPoint walks retained entries and samples TreeDensityField without TreeAssetRegistry, GLTF, textures or animation mixers": "TreeChunkLodRenderer.forEachSchematicPoint читает retained entries и TreeDensityField без TreeAssetRegistry, GLTF, textures и animation mixers.",
    "WorldWindParticleRenderer packs real XYZ resident ranges into its single owner-managed GPU pool": "WorldWindParticleRenderer упаковывает реальные XYZ resident ranges в единый owner-managed GPU pool.",
    "WorldWindRegionTraceView reads the existing WorldWindRegionSetLayout and its Near/Mid/Far/Preload XYZ windows": "WorldWindRegionTraceView читает существующий WorldWindRegionSetLayout и его XYZ-окна Near/Mid/Far/Preload.",
    "Top/side/bottom shell meshes with camera-frustum allocation": "Верхние, боковые и нижние shell meshes с camera-frustum allocation.",
    "The same records with Mid/Far per-tier shell resolutions": "Те же records с per-tier разрешением shell для Mid/Far.",
    "getIslandFieldSurfaceBounds samples records without geometry": "getIslandFieldSurfaceBounds читает records без geometry.",
    "CloudScreenPass march of the Upper/Island demand intervals": "CloudScreenPass выполняет march интервалов demand Upper/Island.",
    "The same pass at reduced screen_scale / screen_steps": "Тот же pass с уменьшенными screen_scale/screen_steps.",
    "resolveCloudFieldVerticalBounds volumes without the GPU state field": "Объёмы resolveCloudFieldVerticalBounds без GPU state field.",
};

const hasCyrillic = (value: string) => /[А-Яа-яЁё]/.test(value);

/** Primary Map labels stay English/technical; exact reasons remain Russian. */
export function localizeWorldMapReason(reason: string | null | undefined, fallback: string) {
    const value = String(reason ?? "").trim();
    if (!value) return fallback;
    if (hasCyrillic(value)) return value;
    return REASON_TRANSLATIONS[value]
        ?? `Поставщик сообщил техническую причину: ${value}`;
}

export function localizeWorldMapEvidence(evidence: string | null | undefined) {
    const value = String(evidence ?? "").trim();
    if (!value) return "Свидетельство среды выполнения не опубликовано.";
    if (hasCyrillic(value)) return value;
    return EVIDENCE_TRANSLATIONS[value]
        ?? `Техническое свидетельство среды выполнения от поставщика: ${value}`;
}
