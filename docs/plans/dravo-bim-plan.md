# Dravo BIM — sketch-dən layihə paketinə qədər (plan)

Tarix: 2026-12-20 · Status: təklif, təsdiq gözləyir

## Məqsəd

İstifadəçi Dravo Sketch-də kütlə (massing) konsepti çəkir → bir kliklə BIM sistemi mövcud footprint-lər
əsasında memarlıq və konstruksiyanı tamamlayır → IFC, hesabat və tam layihə paketi çıxır:
planlar, fasadlar, kəsiklər, renderlər, title block-lu vərəqlər və smeta.

## Əsas qərar: köçürmə yox, iki mərhələli app

BimCraft (`getcadcraft/bimcraft`, Apache-2.0, v0.15.1) bu işin böyük hissəsini artıq edir, amma onun
modeli **IFC-nin özüdür** (`w.api.GetLine`, IFC xətləri), Dravo-nunki isə öz həndəsə nüvəsidir
(`model.js`, `def.faces/edges`). "Develop a mass" kodu tək deyil: `model-ops`, `model-levels`,
`model-walls`, `model-slabs`, `res-roof`, `building-add`, `ifc-util`… zəncirinə bağlıdır. Onu Dravo-nun
modelinə köçürmək BimCraft-ın IFC nüvəsini yenidən yazmaq deməkdir.

Üstəlik körpü artıq var:

| Hissə | Harada | Vəziyyət |
|---|---|---|
| Kütlə → IFC (`CadCraft_SiteMass` pset, mərtəbə başına `IfcSpace`) | Dravo `app/massing-mc.js`, `app/massing/mass-ifc.js` | ✅ var |
| Tabdan taba ötürmə (IndexedDB, upload yoxdur) | Dravo və BimCraft `app/handoff.js` (eyni fayl) | ✅ var |
| "Massing to BimCraft" dialoqu | Dravo `app/massing-mc-ui.js` (İxrac menyusu) | ⚠️ var, amma `data-bim-url` təyin edilmədiyi üçün "Göndər" düyməsi gizlidir |
| Kütlə variantlarını qəbul + "Develop" | BimCraft `mass-options-ui.js`, `model-site-mass.js` | ✅ var |
| Divar/döşəmə/dam generatoru (flat, gable, hip, shed, mansard, barrel) | BimCraft `building-from-numbers.js` (`buildShellIn`) | ✅ var |
| Açılışlar, sütunlar, pilləkənlər | BimCraft `model-openings.js`, `model-columns.js`, `res-stair.js`, `stair-family.js` | ✅ əl ilə alətlər var, **avtomatik qayda yoxdur** |
| Plan, kəsik, fasad, vərəqlər, title block, PDF dəsti | BimCraft `res-sheets.js`, `title-block.js`, `sheet-sets.js`, `elev-*`, `section-*` | ✅ var, **avtomatik dəst yığımı yoxdur** |
| 5D smeta (material + əmək + itki, CSV/XLSX, IfcCostSchedule) | BimCraft `cost5d.js`, `cost5d-ifc.js`; TakeoffCraft qiymətləri | ✅ var, **qiymət cədvəli verilmir** |
| Fotoreal render | Dravo `dravo-realistic.js` (three-gpu-pathtracer, MIT) | ✅ var |

**Qərar:** Dravo = iki app, bir origin:
- **Dravo Sketch** — bu repo (ModelCraft fork-u): konsept, kütlə, render.
- **Dravo BIM** — BimCraft-ın fork-u: BIM, çertyoj, smeta, paket.

Yeni yazılacaq kod iki yerdədir: körpü parametrləri (Sketch) və avtomatlaşdırma (BIM).
Open BIM Studio, Bonsai, IfcOpenShell, web-ifc və s. **app-a daxil edilmir** (MPL/LGPL/GPL/AGPL);
lazım olsa yalnız IFC ilə ayrıca yoxlama aləti kimi.

## Mərhələlər

### Faza 0 — Hazırlıq (1–2 gün)

1. **Test qurğusunu Windows-da işlət.** `npm test` hazırda 16 faylın 14-ündə `ERR_UNSUPPORTED_ESM_URL_SCHEME`
   ilə yıxılır (`d:` yolu `import()`-a URL kimi verilmir; `pathToFileURL` lazımdır). Bu düzəlmədən heç bir
   sonrakı addım yoxlana bilməz.
2. **Dravo BIM repo-su:** `getcadcraft/bimcraft`-ı öz hesabınızda fork edin (`dravo-bim`). Upstream-i
   `upstream` remote kimi saxlayın ki, yeniliklər alınsın.
3. **Brendinq və lisenziya:** LICENSE, NOTICE, PROVENANCE saxlanır; TRADEMARKS.md-yə görə UI-da "BimCraft"
   adı Dravo BIM ilə əvəz olunur (`devshell/app.json` → `name`, `index.html` başlıqları, `lang/*.json`-dakı
   app adı). Kod daxilindəki identifikatorlar (`bimcraft.js`, `cadcraft-handoff`) dəyişmir — upstream ilə
   birləşdirmə asan qalsın.

**Hazırdır, əgər:** `npm test` hər iki repo-da Windows-da keçir; Dravo BIM açılır və brendi düzgündür.

### Faza 1 — Körpünü qoşmaq (2–3 gün)

1. **Bir origin:** Dravo-nun `devshell/serve.mjs`-i `/bim/` altında Dravo BIM-in səhifəsini və
   `/assets/apps/bimcraft/dev/` altında onun `app/` qovluğunu da versin (yol `.env`-də `DRAVO_BIM_DIR`).
   `handoff.js` IndexedDB işlədir, ona görə hər iki app **eyni origin**-də olmalıdır.
2. **Göndər düyməsi:** Dravo səhifəsinin kök elementinə `data-bim-url="/bim/"` və `data-bim-app="Dravo BIM"`
   (`actions-ui.js:99` bunları oxuyur) — "Massing to BimCraft" dialoqunda göndər düyməsi görünəcək.
3. **Menyu adı:** "Massing to BimCraft…" → "BIM-ə göndər…" (`app/lang/*.json`, az daxil).
4. **Vahidlər:** Dravo default-u artıq `mm`; `mass-ifc.js` faylı layihənin vahidində yazır. BimCraft-ın
   `readMasses` mm-ə çevirir — sınaqla təsdiqləmək.

**Hazırdır, əgər:** Dravo-da 12×8×6 m qutu → "BIM-ə göndər" → Dravo BIM yeni tabda açılır, kütlə
variant kimi görünür → "Develop" → 2 mərtəbə divar, döşəmə və dam. Bu ssenari Node testi kimi yazılır
(`massing-mc.js` + `model-site-mass.js` DOM-suz işləyir).

### Faza 2 — "Avto-BIM": bir kliklə bina (1–2 həftə) — əsas yeni iş

Dravo BIM-də yeni DOM-suz modul `auto-bim.js` (+ `auto-bim-ui.js`), hamısı **bir undo addımı**:

| Addım | Qayda (v1, parametrlər UI-da) | İstifadə olunan BimCraft kodu |
|---|---|---|
| 1. Kütlələri inkişaf etdir | Hər kütlə → səviyyələr, xarici divarlar, döşəmələr; dam növü seçilən | `developMass`, `buildShellIn` |
| 2. Pəncərələr | Hər fasad seqmentində şüşə nisbəti (məs. 30%), addım 1.2–3 m, künclərdən ≥ 0.6 m, parapet 0.9 m | `model-openings.js`, `opening-types.js` |
| 3. Giriş qapısı | Ən uzun 1-ci mərtəbə fasadının ortası (və ya küçəyə baxan) | `model-openings.js` |
| 4. Sütun-tir şəbəkəsi | Footprint bbox-u üzrə addım 6–7.5 m, yalnız footprint daxilində | `model-columns.js`, tir modulları |
| 5. Pilləkən | Mərtəbə > 1 olduqda bir nüvə: mərkəzə ən yaxın şəbəkə xanası; döşəmədə açılış | `stair-family.js`, `res-stair.js`, `slab-openings.js` |
| 6. Otaqlar | Mərtəbə başına bir `IfcSpace` (Dravo artıq sahə ilə göndərir) | `mass-ifc.js` çıxışı |

Qayda dəstləri preset kimi: **Yaşayış**, **Ofis**, **Anbar** — JSON-da, sonradan Azərbaycan
normalarına (AzDTN) uyğunlaşdırmaq üçün.

Dravo tərəfində: göndər dialoquna **dam növü, divar tipi, preset** sahələri; dəyərlər `sendHandoff`-un
`meta`-sı ilə ötürülür, Dravo BIM qəbul edəndə Avto-BIM-i həmin parametrlərlə təklif edir.

**Məhdudiyyətlər (v1):** pilləli və ya maili kütlələr "Simplified" kimi gəlir (ən alt kəsik ekstruziya);
`Solid` pset-i (MW.594) çoxhissəli kütlələri qismən daşıyır. Daxili arakəsmələr v1-də yoxdur.

**Hazırdır, əgər:** L, T, U və düzbucaqlı footprint-lər üçün Node testləri: pəncərələr divardan çıxmır,
sütunlar footprint daxilindədir, pilləkən açılışı döşəmədədir, IFC IDS yoxlamasından keçir (BimCraft-ın IDS
yoxlayıcısı var).

### Faza 3 — Layihə paketi (1–1.5 həftə)

Dravo BIM-də `project-package.js` — mövcud vərəq sistemini avtomatik doldurur:

1. **Vərəq dəsti** (`sheet-sets.js`-də "Layihə paketi" dəsti):
   - Titul vərəqi: layihə məlumatı + 3D render;
   - Hər səviyyə üçün plan (ölçülər, otaq adları, sahələr);
   - 4 fasad (Ş/C/Q/G);
   - 2 kəsik (uzununa və eninə, pilləkəndən keçən);
   - Qapı-pəncərə və sahə cədvəlləri;
   - Hamısında title block (`title-block.js`; Dravo üçün öz SVG şablonu — `title-svg.js` dəstəkləyir).
2. **Renderlər:** Dravo Sketch-in realistik rejimindən PNG-lər handoff ilə geri gəlir, ya da BIM-in öz
   render alətləri; titul və render vərəqinə yerləşir.
3. **Smeta:** `cost5d.js` qiymət cədvəli ilə. **Qiymət verilmir** — `prices/` altında istifadəçinin CSV-si
   (material, əmək, itki, vahid; AZN). İxrac: XLSX + IFC-də `IfcCostSchedule`.
4. **Paket ZIP:** `IFC4` + `PDF` (vərəq dəsti, bir fayl) + `XLSX` (smeta) + renderlər + qəbz
   (`sheet-sets.js` receipts).

**Hazırdır, əgər:** Faza 2-nin nümunə binasından bir kliklə ZIP çıxır, PDF-də bütün vərəqlər title
block ilə, smeta cəmi cədvəllə üst-üstə düşür.

### Faza 4 — Geri dövrə (sonra)

Kütlə Dravo Sketch-də dəyişəndə yenidən göndərmək → Dravo BIM-də "update from mass" (BimCraft-da var) ilə
divarlar yenilənir, əl ilə edilən dəyişikliklər qorunur. Daxili arakəsmələr, AzDTN yoxlamaları, enerji
analizi (BimCraft-da `analysis-*` var).

## Risklər

- **BimCraft çox böyükdür** (~49 min fayl, çoxu kömək tərcümələri) — fork-u upstream ilə sinxron saxlamaq
  intizam tələb edir; dəyişiklikləri yeni fayllarda saxlayın, köhnələri az redaktə edin.
- **Avtomatik qaydaların keyfiyyəti** — v1 sadə qaydalardır, memar qərarını əvəz etmir; hər nəticə bir undo
  addımıdır və əl ilə redaktə olunur.
- **Smeta qiymətləri** — heç bir açıq mənbə AZ qiymətləri vermir; istifadəçi/şirkət cədvəli lazımdır.
- **Test borcu** — Faza 0 olmadan Dravo-nun nüvə dəyişiklikləri (`pushPull`) yoxlanmamış qalır.

## Açıq suallar

1. Dravo BIM ayrıca repo olsun (tövsiyə) yoxsa bu repo-da alt qovluq?
2. Birinci prioritet bina tipi: yaşayış, ofis, yoxsa başqa?
3. Hansı norma və qiymət mənbəyi (AzDTN, şirkətin öz cədvəli)?
4. Title block dizaynı: hazır şablonunuz var?
