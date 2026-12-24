# Dravo Hibrid: vahid sistem və plugin sistemi (audit və plan, 2026-12-21)

**Məqsəd.** Hibrid üçüncü ekran rejimidir. Advanced (indiki tam görünüş) və Minimal (səhnə və Dravo AI) olduğu kimi qalır. Hibrid hazır olanda üç rejimi yan-yana sınayıb hansının qalacağına qərar veririk.

Hibrid-in prinsipi: bir nüvə (ModelCraft əsasında, hər funksiyası tam), qalan imkanlar onun üstünə plugin kimi qoşulur. Hamısı eyni UI qaydasına tabe olur. Köhnə menyu və köməkçilərin işini Dravo AI görür.

Bu sənəd dörd oxunuş auditinə (heç bir fayl dəyişməyib) və [dravo-foundation-audit.md](dravo-foundation-audit.md) § 5-dəki hədəf arxitekturaya söykənir.

---

## 1. Audit: nə tapıldı

### 1.1 İkonlar: bir ekranda üç ikon sistemi
| Dəst | Təxminən say | Harada |
|---|---|---|
| Bootstrap `bi-*` | ~1300 istinad | nüvə (`ui.inc`, `input-modelcraft.js`, `context-menu-ui.js`), Sculpt paneli |
| Tabler `ti-*` | ~220 | `sketchgen-tabler.js` `.bi`-ləri iş vaxtı `.ti`-yə çevirir (128 cütlük `BI_TO_TI`); Dravo faylları |
| Dravo SVG paketi (`/assets/dravo-icons`) | 127 ikon × 4 tema | alət zolağı, dok, BIM (`TOOL_TO_SVG`, `ACT_TO_SVG`) |
| Studiyalarda | lucide (Factory), öz SVG-ləri (Render), CadCraft inline SVG (951) | |

**Bir ikon, bir neçə məna (qarışıqlıq):**
- `arrow-clockwise`: Redo, Orbit və mesh-də Rotate.
- `arrows-move`: Move və Pan.
- `scissors`: Section, Cut və Explode.
- `ti-sparkles`: AI, Realistik, Render Studio, Minimal və Face studio.
- `BI_TO_TI` cütləri birləşdirir: Save = Import (`ti-download`), Full screen = Extents (`ti-maximize`).

**Bir iş, bir neçə düymə:**
- Orbit, Pan və Zoom həm alət sətrində, həm alət zolağında var.
- Copy və Paste eyni alət sətrində iki dəfə var.
- 4 müxtəlif «Daha çox» düyməsi var.
- Sculpt-a 4, Render-ə 5-dən çox giriş var.

**Xətalar:**
- Azərbaycan dilində Export, More və Views menyularının SVG ikonu itir, çünki `MENU_TEXT_TO_SVG` ingiliscə mətnlə axtarır.
- `D:\sketchgen\icons\` heç vaxt istifadə olunmayan surətdir.

### 1.2 Studiyalar: hərəsi ayrı tətbiq kimidir
| Studiya | Harada yaşayır | Necə görünür | Öz təkrarları |
|---|---|---|---|
| Factory / Kitchen | `3DGEN-Factory` (React, ayrı repo, yalnız oxunur) | iframe, öz origin-i | öz header-i, ixrac menyusu, AI Command Center, undo, loader |
| Render | `3DGEN- renderer` (vanilla, ayrı repo, yalnız əlavə) | iframe | öz AI paneli, render/ixrac/import dialoqları, mühit seçən start ekranı, loader |
| Sculpt | vendor Mesh Editor və Dravo host/panel | iframe | öz undo zolağı, iki «göndər» düyməsi, öz loader-i |
| CAD | Dravo BIM, `/cad/` proxy | eyni origin-də iframe | öz söhbəti («Dravo memar»), öz loader-i, dil almır |
| Realistik | səhifənin içində | HUD zolağı | öz çıxış düyməsi; CSS-i mövcud olmayan tokenlərdən istifadə edir |

- **İki çərçivə və iki protokol:** `.dv-ext` (`dravoFactory:1`) və `.sg-cad` (`dravoCad:1`).
- **Dörd token sistemi:** `--sg-*`, Factory `--bg/--accent`, Render `--tw-*`, Sculpt `--acc/--tx`. Hər studiyada tünd fon başqa rəngdədir: #171717, #191919, #1b1b1d.
- **Rebrend kövrəkdir:** mətn DOM-da əvəz olunur, rənglər regex ilə dəyişdirilir. Ortaq tema müqaviləsi yoxdur.

### 1.3 Starter, loader, köhnə menyular
- **Starter iki dənədir:** Dravo-nun başlanğıc səhifəsi və Render-in mühit seçən loader-i. Başlanğıc səhifəsinin özündə də studiya seçimi 2–3 dəfə təkrarlanır: kartlarda, «Studiyalar» sütununda və görünüş keçidində.
- **Loader:** hər studiyada 2–3 loader üst-üstə düşür (Dravo-nun ripple loader-i və studiyanın öz loader-i).
- **Tanışlıq ekranları:** başlanğıc səhifəsindən başqa üç tanışlıq qatı var: «Dravo-da yenisiniz?» toast-u, ilk model turu və başlanğıc ipucu. Toast Advanced-da başlanğıc səhifəsinin üstünə çıxa bilir.
- **Rejim keçidi altı yerdədir:** footer, Alt+M, başlanğıc səhifəsi, Tənzimləmələr, köşədəki nişan və AI.
- **Nüvədə AI-a bənzər üç panel var:** ask, suggest və activity. Hər üçü Dravo AI-ın işini təkrarlayır.
- **Header:** Kömək, Problemlər, dil seçimi, yazıların göstərilməsi, pin tabları və «Daha çox» (9 panel).
- **Alət sətri:** İş sahəsi seçimi (Model, Mesh, …, Render), Camera qrupu (alət zolağı ilə təkrar) və klaviatura sxemi.
- **Xəta:** AI-ın `set_theme` aləti `cc-space-change` hadisəsini göndərmir, ona görə header ikonu və başlanğıc səhifəsi köhnə vəziyyətdə qalır.

### 1.4 Kernel, plugin, AI
Kernel (`app/dravo/kernel.js`) yaxşı təməldir:
- feature-lər `requires` sırası ilə başlayır;
- alət adları sahibinə bağlıdır;
- yalnız aktiv feature-in alətləri və prompt-u istifadə olunur;
- feature dayananda öz izlərini təmizləyir;
- yaddaş və layihə məlumatı feature-ə görə ayrılıb.

Əsl plugin sistemi üçün çatışmayanlar:
- **Manifest yoxdur:** versiya, ikonlar, alətlər, slotlar, icazələr və iş rejimi elan olunmur.
- **İdarə:** plugin iş vaxtı yüklənmir və dayandırılandan sonra yenidən açılmır.
- **Slot yalnız header üçündür:** sub-header, sidebar, sağ panel, aşağı toolbar və footer üçün slot yoxdur, ona görə hər feature öz DOM-unu qurur.
- **AI alətlərinin yönləndirilməsi:** hər sorğuya bütün aktiv alətlər gedir (65-ə qədər). İş rejiminə görə seçim yoxdur.
- **Təhlükəsizlik:** `confirm` və `group` təhlükəsizlik mənası daşımır. Məsələn, `clear_scene` təsdiqsiz işləyir.
- **AI auditi yoxdur:** alətlərin Claude ilə real seçim yoxlaması (eval) yoxdur, yalnız regex testləri var.
- **AI öz işini görmür:** səhnənin şəklini çəkən alət yoxdur.
- **Model:** default `claude-sonnet-5-5`; thinking/effort açıq göndərilmir.

### 1.5 Əsas 3D səhnə (three.js): klassik görünür
İndiki vəziyyət:
- fon düz rəngdir (`#191919`);
- işıq yalnız hemi və günəş işığıdır;
- mühit işığı (environment), tone mapping və ambient occlusion yoxdur;
- üfüqə doğru solğunluq yoxdur;
- eksen xətləri sonsuzdur;
- torun böyük və kiçik xətləri seçilmir.

---

## 2. Əsas prinsip: hər iş axınının bir evi var, dublikat yoxdur

- **Sadə iş axını** nüvədə bir düymədir, məsələn ölç, kəs, güzgü, boya.
- **Ətraflı alət tələb edən iş axını** öz plugin-idir və öz bölməsində peşəkar şəkildə görülür. Nüvədə ondan yalnız bir giriş düyməsi qalır.
- **Eyni iş iki yerdə olmur.** Hər iş axınının bir evi var, başqa yerlər yalnız ona aparır.
- **Bir 3D səhnə və bir CAD səhnəsi bütün addon-lara xidmət edir.** Addon ayrıca ekran (ikinci, üçüncü pəncərə) açmır. O, yalnız öz funksiyalarını, alətlərini və panellərini bu ortaq səhnəyə gətirir. Beləliklə addon-lar yüngülləşir və istifadəçi studiyalar arasında fərq hiss etmir.
  - **Bu gün:** Factory/Kitchen (React + r3f), Render (WebGPU) və Sculpt (Babylon) öz mühərrikləri olan ayrı tətbiqlərdir və iframe-də açılırlar.
  - **Hədəf:** onların funksiyaları ortaq three.js səhnəsində işləyən addon-lara çevrilir: Sculpt fırçaları səhnədəki mesh-də, Factory parametrləri səhnədəki obyektdə, Render isə səhnənin öz işıq və material qatında işləyir.
  - **Yol:** bu, ayrıca böyük mərhələdir (H8). Hər studiya üçün: əvvəl onun əsas funksiyası ortaq səhnədə yazılır, sonra iframe Hibrid-də bağlanır. Sculpt birinci gedir, çünki onun işi (mesh üzərində fırça) ortaq səhnəyə ən yaxındır. Factory və Render repo-larında dəyişiklik tələb olunsa, ayrıca icazə ilə edilir.

| İş axını | İndi neçə yerdədir | Tək evi (Hibrid-də) |
|---|---|---|
| Heykəltəraşlıq | nüvənin Sculpt iş sahəsi (`ws-sculpt.js`, 15 fırça), Edit › Sculpt, Dravo Sculpt studiyası, sağ klik menyusu | **Sculpt plugin-i** (Dravo Sculpt). Nüvənin Sculpt iş sahəsi və menyu girişləri Hibrid-də gizlənir, yalnız bir giriş qalır. |
| Render | Export menyusunda render/live/live-window, `ws-render`, Realistik, Render Studio, başlanğıc kartı | **Render plugin-i**: Realistik (canlı) və Render Studio (son şəkil) bir bölmənin iki rejimi olur |
| Sketch / modelləmə | nüvə alətləri, face studio, follow studio, param HUD | **Sketch plugin-i** (nüvə alətləri əsasında): sub-header-də ixtisas alətləri, panellər onun bölməsində |
| BIM / CAD | BIM paneli, BIM dok, CAD alt zolağı, `.sg-bvs`, ixrac menyuları | **BIM plugin-i**: plan, fasad, kəsik, vərəq və IFC bir yerdə |
| Mebel / Mətbəx / Fabrik | başlanğıc kartları, «Studiyalar» sütunu, görünüş keçidi, sağ klik menyusu | **Factory plugin-i** (Kitchen onun bölməsidir) |
| Mesh / UV / Curve / Shading / Animate | nüvənin iş sahələri | hər biri ya plugin olur, ya da sadədirsə nüvədə düymə kimi qalır. Bu, H0-da bir-bir qərarlaşdırılır. |

## 2.1 Hibrid: hədəf quruluş

```
┌──────────────────────────────── HEADER ────────────────────────────────┐
│ Dravo · layihə adı · [İş rejimi: Sketch ▾] · Addon ▾ ... Start ⚙ Ekran ✦AI │
└────────────────────────────────────────────────────────────────────────┘
        ┌──────── ÜZƏN SUB-HEADER (iş rejiminin ixtisas alətləri) ────────┐
        │ Sketch-də: xətt, düzbucaq, dairə, qövs …  ·  görünüş keçidi     │
        └────────────────────────────────────────────────────────────────┘
┌──┐                                                            ┌──────────┐
│S │                                                            │ SAĞ PANEL│
│I │                    3D SƏHNƏ (peşəkar görünüş)              │ tablar:  │
│D │                                                            │ Məlumat  │
│E │                                                            │ Stil     │
│B │                                                            │ Struktur │
│A │                                                            │ plugin   │
│R │        ┌──── AŞAĞI TOOLBAR (ortaq alətlər) ────┐            │ panelləri│
└──┘        │ seç daşı fırlat ölç · geri irəli · ✦AI │            └──────────┘
            └───────────────────────────────────────┘
┌─ FOOTER (minimal): ölçü qutusu · vahid · tutma · status ─────────────────┐
```

- **Header:** yalnız brend, layihə, iş rejimi seçimi, **Addon** menyusu, Start, Tənzimləmələr, Ekran və AI. Dil, tema, Kömək, Problemlər və «Daha çox» header-dən çıxır. Dil və tema Tənzimləmələrə və başlanğıc səhifəsinə köçür, qalanlarını AI görür.
- **Üzən sub-header:** yalnız aktiv iş rejiminin ixtisas alətləri və görünüş keçidi.
- **Sidebar:** ortaq alətlər (kamera, seçim, təşkil) və qatlanan struktur (outliner).
- **Sağ panel:** tək panel, tablar ilə. Plugin-lərin panelləri buraya slot kimi girir.
- **Aşağı toolbar:** ortaq dəyişdirmə alətləri, geri və irəli, AI.
- **Footer:** ölçü qutusu (VCB), vahid, tutma, toqquşma, status və Ekran menyusu.

**Hibrid-də gizlənənlər** (Advanced-da hamısı yerində qalır, heç nə silinmir):
- «Daha çox» menyusu, nüvənin ask, suggest və activity panelləri;
- Kömək düyməsi (işini AI görür) və Problemlər (`problems_list` AI aləti olacaq);
- header-dəki dil seçimi, yazıların göstərilməsi və pin tabları;
- İş sahəsi seçimi (iş rejimi onu əvəz edir) və Camera qrupu;
- klaviatura sxemi (yalnız Tənzimləmələrdə qalır) və təkrarlanan Copy/Paste;
- tanışlıq toast-u, ilk model turu və başlanğıc ipucu;
- nüvənin 15 layout-u.

### 2.2 İş rejimləri (work modes)
| İş rejimi | İxtisas alətləri (sub-header) | Plugin |
|---|---|---|
| Sketch / Model | xətt, düzbucaq, dairə, qövs, push-pull, offset, follow, ölçü… | nüvə |
| BIM / CAD | divar, qapı, pəncərə, otaq, plan, fasad, kəsik, vərəqlər, smeta, IFC | bim, cad |
| Mebel / Mətbəx / Fabrik | Factory və Kitchen əmrləri | factory |
| Heykəltəraşlıq | fırçalar, boya | sculpt |
| Render | mühit, kamera, işıq, şəkil | render, realistik |

Ortaq alətlər (seç, daşı, fırlat, miqyas, orbit, pan, zoom, kadr, geri, irəli, sil, ölç, ixrac, AI) hər iş rejimində eyni yerdə və eyni ikonla durur. Studiya açıq olanda bu düymələr protokol ilə həmin studiyanın öz əmrlərinə ötürülür. Studiyanın öz undo, orbit və ixrac düymələri Hibrid-də gizlənir.

---

## 2.3 Ortaq nüvə: hər addon-un istifadə etdiyi, heç birinin təkrar yazmadığı hissələr
İstifadəçinin qərarı (2026-12-21): ortaq hissələr nüvədədir, addon-lar onları işlədir və öz nüsxələrini yaratmır.

| Ortaq hissə | Nüvədə | Addon nə edir |
|---|---|---|
| **Daimi ikonlar və alətlər:** seç, sil, orbit, pan, zoom, köçür, fırlat, geri və irəli al, ölç | `dravo.tools`: bir dəst, bir ikon dəsti, hər ekranda eyni yerdə | öz ixtisas alətlərini əlavə edir; seç, sil və orbit-i təkrarlamır |
| **Səhnə 3D və 2D** | `dravo.scene`: bir three.js 3D səhnəsi və bir 2D (CAD) səhnəsi; seçim, qatlar, kamera | obyektlərini bu səhnəyə qoyur, ayrıca viewport açmır |
| **Hesabat sistemi** | `dravo.report`: bölmələrdən bir hesabat (cədvəl, mətn, şəkil); PDF, CSV, XLSX | öz bölməsini verir: smeta, kəsim siyahısı, istehsal, IFC yoxlaması |
| **Render sistemi** | `dravo.render`: Realistik (canlı) və Dravo Render (studiya); şəkil və video | `render.picture()` çağırır, öz renderini yazmır |
| **İdxal və ixrac** | `dravo.io`: bir «Aç / İdxal / İxrac» menyusu, formatlar reyestri | öz formatını qeydiyyatdan keçirir: IFC, SDNF, DSTV, DXF, GLB, CSV… |

Hər addon-un manifest-i hansı ortaq hissələri işlətdiyini deyir. Addon meneceri bunu göstərir, AI auditi isə təkrarlanan aləti (məsələn addon-un öz «sil» düyməsini) qeyd kimi tapır.

**Vəziyyət (2026-12-21): quruldu.**
- `app/dravo-core.js` (feature `core`, Dravo-nun ilk yüklənən hissəsi) beş xidmət verir: `dravo.tools`, `dravo.scene`, `dravo.report`, `dravo.render`, `dravo.io`.
- Baza tətbiq `window.modelcraft`-a bunları açır: `act`, `setTool`, `zoomExtents`, `download`, `frameSelection`, `onSelection`.
- Kernel hadisələri: `tool.changed`, `selection.changed`.
- **Bir GLB rutini:** `dravo.scene.insertGlb`. BIM, Factory, Kitchen və Sculpt onu istifadə edir. Əvvəl eyni kodun üç surəti vardı.
- **Hesabatlar:** model, Dravo BIM smetası, Factory və Kitchen istehsal siyahısı. Çıxış formatları: PDF (Liberation Sans ilə, Azərbaycan hərfləri daxil), CSV, Markdown.
- **İxrac:** GLB, BIM IFC, BIM paketi.
- **Ortaq hissələr:** bir yükləmə, bir ikon qurucusu.
- **Dravo AI:**
  - Yeni alətlər: `report_list`, `report_make`, `export_list`, `export_file`.
  - `app_command` artıq düymələri klikləmir, nüvəni çağırır.
  - `set_theme` səhvi düzəldildi: indi tətbiqə xəbər verir.
- **Hələ qalanlar:**
  - iki dock-un (`.sg-bottom-dock`, `.sg-bim-dock`) bir qurucuya keçməsi;
  - Sculpt-un öz alət çubuğunun ortaq alətlərlə əvəzlənməsi (Sculpt iframe-də ayrı səhifədir, H8);
  - köhnə addon yükləyicisinin `exporters()`-inin İxrac menyusunda göstərilməsi;
  - XLSX yazıcısı.

**Görünüş keçidi və Dravo BIM paketi (2026-12-21): quruldu.**
- **Görünüş keçidi nüvənindir** (`app/dravo-viewbar.js`, feature `viewbar`).
  - Kernel-in hər görünüşünü ikonu ilə göstərir, yalnız işlək addon-larınkını.
  - Kernel `views.changed` hadisəsini yayır.
  - Model baza görünüşdür.
  - Hər addon öz görünüşünü gətirir. Görünüş özü daxil olur və çıxır (`enter`/`leave`):
    - Eskiz, CAD — BIM paketi;
    - Realistik — `dravo-realistic.js`;
    - Factory, Kitchen, Render, Sculpt — `dravo-factory.js`.
  - `studio_view` AI aləti nüvənindir; `render_realistic` Realistik-indir.
- **Dravo BIM bir paketdir:** `app/dravo/addons/bim/`.
  - `addon.json`: `bim.js`, `studio.js`, `concept.js`, `ai.js`, `bim.css`, `cad-embed.*` və `server.mjs` (`/api/bim/`, `/cad/`, mühərriki işə salmaq).
  - `app/dravo.json` yalnız qovluğu adlandırır (`"addons"`).
  - Səhifəyə paketi `serve.mjs dravoLayer()` və `render.php` qoyur.
  - Paketin server hissəsini `serverAddons()` yükləyir.
- **Sübut:** qovluq olmadan Dravo başlayır.
  - 11 feature-in hamısı aktivdir.
  - `/api/bim/` və `/cad/` 404 qaytarır.
  - BIM alətləri, görünüşləri və hesabatları yoxdur.
  - Dravo AI-ın öz prompt-u BIM vəd etmir.
  - Testlər paketdən kənarda heç bir modulun ondan import etmədiyini yoxlayır.
- **Dravo Metal, M1 (2026-12-21), M2 və M3 (2026-12-22): quruldu.** Paket: `app/dravo/addons/metal/`.
  - `engine.js` öz mühərrikidir, səhifədə işləyir, DOM-suzdur:
    - profil kataloqu: IPE, HEA, HEB (EN 10365 kütlələri), Z və C, SHS, RD;
    - Anbar, Angar (alında darvaza və qapı tiri) və Sex presetləri;
    - portal çərçivələr, alın dirəkləri, proqonlar, divar tirləri, karniz tirləri, bağlantılar, baza plitələri;
    - kəsim siyahısı.
  - `mesh.js` hər elementi qapalı bərk cisim kimi GLB-yə yazır (həcmi profilin kütləsinə ±6 % uyğundur).
  - `metal.js`:
    - panel; ölçülər faylla saxlanır;
    - modelə `dravo.scene.insertGlb` ilə bir undo addımı kimi gedir, köhnə karkası yerində əvəz edir;
    - `metal-cutlist` hesabatı (PDF) və CSV ixracı;
    - görünüş zolağında Metal düyməsi;
    - başlanğıc ekranında «Metal konstruksiya» kartı.
  - `ai.js` alətləri: `metal_state`, `metal_set`, `metal_build`, `metal_cut_list`, `metal_profiles`.
  - **M2 (2026-12-22): quruldu.** Hər növün öz ölçüləri (`FIELDS`), hədləri (`limits`) və rolları var; panel yalnız onları göstərir:
    - **Barnhouse:** dik dam (25–50°), hər çərçivədə riqel bağı;
    - **A-frame:** riqellər yerdən mahyaya, döşəmə tiri, riqel bağı, alın dirəkləri;
    - **Konteyner ev:** ISO 668, 20/40 ft, standart və High Cube, yan-yana 1–6, 1–3 mərtəbə; künc dirəkləri, yan və uc tirlər, döşəmə eninə tirləri, real büzməli təbəqələr. Yan-yana konteynerlərin arasındakı divarlar çıxarılır, bunun yükdaşıyan divar olduğu deyilir.
  - **M3 (2026-12-22): quruldu.** Qəfəs qüllə, 4 ayaqlı, bərabər künclüklərdən (L, EN 10056 kütlələri):
    - 6–60 m, daralan və ya düz; panellərin nisbəti bütün hündürlük boyu eynidir;
    - X, K və ya ziqzaq bağlantı; ayaqlar 12 m, nərdivan yanları 6 m-dən uzun kəsilmir;
    - üst meydança, məhəccər, lyuk və nərdivan;
    - profillər incəlik həddi ilə (ayaq 120, diaqonal 180, üfüqi bağ 250) seçilir, hədd keçiləndə deyilir;
    - külək, özül, anker və nərdivanın düşmədən qoruması hesablanmayıb: panel, hesabat və AI bunu deyir. Su çəni, dartqılı dor, üç ayaqlı və boru qüllə yoxdur.
  - **Profillər təxmini qayda ilə seçilir** (portal riqeli ≈ aşırım / 60). Bu, konstruktiv hesab deyil: panel, hesabat və AI bunu deyir.
  - **M4, birinci hissə (2026-12-22): quruldu.** Örtük, qapı və pəncərələr (`clad.js`, ortaq vektorlar `geom.js`):
    - sendviç panel (60–150 mm) və ya profnastil T35; dam, divar və alınlar 1 m enli, 13.5 m-dən uzun olmayan real panellərə bölünür, meylə görə kəsilir;
    - yan divarlarda pəncərə (çarpaz bağlantılı aralıqlara qoyulmur), ön alında qapı, angarda seksiyalı darvaza, barnhouse, A-frame və konteynerdə şüşəli ön alın; tirlər açılışda kəsilir, ətrafına polad çərçivə qoyulur;
    - konteynerin öz təbəqələrində pəncərə və qapı kəsilir;
    - hesabat və AI: panellər (sifariş ölçüsü), açılışlar, haşiyələr (metr); örtüyün çəkisi poladdan ayrıdır;
    - örtük susmaya görə söndürülüb; panelin aşırımı və yükü yoxlanmır, bu deyilir;
    - şüşə ortaq nüvənin `insertGlb({ paints })` seçimi ilə Dravo-nun öz şüşə materialını alır.
  - **M4, ikinci hissə (2026-12-22): quruldu.** Birləşmələr (`joints.js`), susmaya görə açıqdır:
    - baza plitəsi və 4 anker; karnizdə riqel flanşı, dirək başlığı, anbar, angar və sexdə vut və sərtlik lövhələri; mahya flanşları; 12 m-dən uzun riqel hissələrə bölünüb flanşla calanır;
    - alın dirəklərinin, bağların, döşəmə və karniz tirlərinin uc lövhələri; dartqıların lövhə, çəngəl və muftası; proqon və divar tirlərinin oturacaqları;
    - elementlər həqiqi bitdiyi yerdə kəsilir: siyahıda sifariş uzunluğu, uc bucaqları və orta xətt üzrə çəki; lövhələr deşikləri ilə, boltlar və ankerlər ölçü və sinfi ilə ayrıca cədvəldə (polad çəkisinə daxil deyil);
    - testlə yoxlanır: hər lövhə və bolt qapalı cisimdir, hər bolt öz ölçüsündə deşikdən keçir;
    - ölçülər təxmini qayda ilədir, bolt, lövhə, qaynaq və anker möhkəmliyi hesablanmayıb: panel, hesabat və AI bunu deyir;
    - hələ yoxdur: açılış çərçivələrinin və darvaza tirinin bərkidilməsi; dirək və ya riqel I profil deyilsə, əsas düyün qurulmur (deyilir). Konteyner qaynaqlıdır.
  - **Realistik rejimdə şüşə (2026-12-22):** kitabxana şüşəsi əvvəl qeyri-şəffaf boya kimi görünürdü, indi canlı şəkildə və path tracing-də şəffafdır. Çəkim qarmağına `built()` addımı əlavə edildi (səhnə qurulandan sonra, çəkilməzdən əvvəl).
  - **M4, üçüncü hissə, və M5 (2026-12-22): quruldu.** Qüllənin boltlu düyünləri və ayaq calaqları, hissə markaları, DSTV (NC1), SDNF, çertyojlar; sex: əməliyyatlar, dəzgahlar, istehsal planı.
    - DSTV faylları real dəzgahda yoxlanmayıb: əvvəl dəzgahın öz baxış proqramında açılmalıdır;
    - sex normaları (vaxt, sürət) təxmindir, müəssisənin öz rəqəmləri ilə əvəz edilməlidir.
  - Qalıb:
    - 3DGEN `steel.*` körpüsü (`server.mjs`) — hesab və SDNF üçün.

**engin repo-su:** 2026-12-21-də istifadəçi `engin` (3dgen-engine, 3dgen-ai) repo-sunda bölünmə işinə icazə verdi: `dgen_bridge.py`-nin hissələrə ayrılması və addon endpoint-ləri. Commit yenə yalnız razılıqla edilir.

## 3. Mərhələlər

### H0: Plugin təməli (kernel üstündə)
- **Manifest:** `api.addon({ id, title, icon, version, description, workModes, commands })` feature-in içində elan olunur (H0-da quruldu). Feature-in alətləri, prompt hissələri, görünüşləri və menyu bəndləri `addon` sahəsi ilə öz addon-una bağlanır.
- **Addon = paket:** hər addon öz qovluğunda ayrıca paketdir: `addons/<id>/` (manifest, kod, ikonlar, AI alətləri, dillər) və lazım olsa öz mühərriki (məsələn Sculpt-un mesh mühərriki, Render-in path tracer-i). Ortaq qayda yalnız budur: addon ayrıca ekran açmır, nəticəsini ortaq 3D/CAD səhnəsinə və ortaq UI-a (slotlar, sağ panel, Addon menyusu) gətirir. Mövcud feature-lər bu qovluq quruluşuna H8-də köçürülür.
- **Slotlar:** `header`, `subheader`, `sidebar`, `panel` (sağ panelin tabları), `toolbar` (aşağı) və `footer`. Hər birinin sahibi var, plugin dayananda təmizlənir.
- **İdarə:** iş vaxtı `start`/`stop`/`restart`.
- **«Addon» menyusu** (SketchUp-ın Extensions sistemi kimi): header-də bir düymə. Açılanda bütün plugin-ləri bir siyahıda göstərir: ikon, ad, iş rejimi, versiya, AI auditinin nəticəsi.
  - Hər plugin-in əmrləri onun alt menyusundadır. Plugin-in onlarla düyməsi ekranda durmur, bu menyuda gizli qalır.
  - Ekranda yalnız aktiv iş rejiminin bir neçə əsas aləti qalır. İstifadəçi istəsə, bir əmri toolbar-a bərkidə (pin) bilər.
  - Menyunun sonunda «Addon meneceri» var: aç/bağla, yenidən başlat, ətraflı məlumat, AI auditini işə sal. Bu, Tənzimləmələrdəki ayrıca «Plugin-lər» siyahısını əvəz edir.
  - Dravo AI menyunun bütün əmrlərini tanıyır və istənilən addon əmrini adı ilə çağırır.
- **İş rejimi xidməti:** `dravo.work.set('sketch'|'bim'|'furniture'|'sculpt'|'render')`. Hansı ixtisas alətlərinin, panellərin və AI alətlərinin görünəcəyini bu xidmət müəyyən edir.
- Mövcud 11 feature manifestlə yenidən elan olunur: BIM, CAD, Realistik, Factory, Kitchen, Render və Sculpt plugin olur.

**H0 vəziyyəti: hazırdır (2026-12-21).**
- `app/dravo/kernel.js`:
  - `api.addon()`, `dravo.addons` (list, get, enabled, usable, setEnabled, run, pins, pin, restart);
  - `dravo.work` (all, sketch, bim, furniture, sculpt, render; yaddaşda saxlanır, susmaya görə «all»);
  - `dravo.start(id)`: onunla birlikdə dayanmış asılı feature-lər də qalxır;
  - altı slot;
  - view-ların sahibi var.
  - AI alətləri, prompt hissələri, görünüşlər və sağ klik bəndləri addon bağlı olanda, ya da iş rejimindən kənarda qalanda çıxır.
- **7 addon:** Realistik, Dravo BIM, Dravo CAD, Dravo Factory, Dravo Kitchen, Dravo Render, Dravo Sculpt. Cəmi 35 əmr.
- `app/dravo-addons.js` header-ə «Addon» menyusunu əlavə edir:
  - iş rejimi seçimi, addon-lar və onların əmrləri;
  - əmri toolbar-a bərkitmək (pin);
  - Addon meneceri: aç/bağla, yenidən başlat, statik AI auditi, başlamayan hissələr.
  - AI alətləri: `addon_list`, `addon_run`, `addon_enable`, `work_mode`.
  - Səhifədə addon-a aid olan hər şey `data-addon` ilə işarələnib, addon bağlananda ekrandan çıxır.
- **Ölçü:** «Heykəl» iş rejimində AI 69 əvəzinə 38 alət, sistem prompt-u isə yarı həcmdə (13,7K əvəzinə 6,8K simvol) alır.
- **Hələ edilməyib:** addon-ların öz qovluqlarına köçməsi (H8). Tənzimləmələrdəki köhnə siyahının əvəzlənməsi H2-də, Hibrid ilə birlikdə edilir.

### H1: İki ikon dəsti
**Vəziyyət (2026-12-22): quruldu.** `app/dravo/icons.js`: hər mənaya bir şəkil, testlə yoxlanır. Kök `icons/` qovluğu silinib (git-dən qaytarıla bilər). Qalıb: `sketchgen-tabler.js`-dəki `BI_TO_TI` və `MENU_TEXT_TO_SVG` hələ köhnə nüvə menyularının ikonlarını çevirir.

- **Tək ikon reyestri:** `dravo.icons` semantik adlarla işləyir (`common.orbit`, `sketch.line`, `bim.wall` …). Hər kəs ikonu ad ilə istəyir, sinif adı ilə yox.
- **Ortaq dəst:** təxminən 30 iş, hərəsinə bir ikon, Dravo SVG paketindən, eyni xətt qalınlığı və ölçü ilə. Hər mənanın öz ikonu olur, beləliklə qarışıqlıqlar aradan qalxır (orbit ≠ redo, move ≠ pan).
- **İxtisas dəstləri:** hər iş rejiminin öz ikonları var və yalnız həmin rejimdə görünür.
- **Təmizlik:** `BI_TO_TI` və `MENU_TEXT_TO_SVG` asılılığı aradan qalxır. Ölü `icons/` qovluğu silinir.

### H2: Hibrid ekran rejimi
**Vəziyyət (2026-12-22): quruldu, tətbiqin ilk ekranıdır.** `app/dravo-hybrid.js` + `.css`. Hamı bir dəfə Hybrid-ə keçirilir, sonra seçilən rejim saxlanır; Advanced və Minimal seçilə bilir (Ekran menyusu, Alt+M, başlanğıc səhifəsi, AI).

**Ekranın dizaynı (2026-12-22, istifadəçinin sifarişi ilə yenidən qurulub):**
- **Bir fon:** `--sheet` (açıq #F6F6F5, tünd #191919) səhnənin, header-in, panellərin, menyuların və studiyaların eyni rəngidir. Hissələri yalnız nazik xətt ayırır. Səhnənin öz qradiyenti yoxdur (`dravo-look.js`); tor və oxlar zəifdir.
- **Simmetriya:** header və footer kənara bitişikdir, axtarış ortadadır. Sol zolaq (alətlər) və sağ zolaq (panellər) şaquli mərkəzdə bir-birinin güzgüsüdür. Sol və sağ panel eyni endədir (`--dvh-w`). Alt başlıq və alət zolağı səhnənin orta xəttindədir.
- **Panellər:** hamısının dizaynı bir fayldadır: `app/dravo/panels.css` (bölmə, sahə, düymə, açar, sürgü, ağac, tab). Addon-un öz CSS-i yalnız yerləşdirməni deyir.
- **İkonlar:** bir rəngdədir; vurğu rəngi yalnız aktiv olanı göstərir.

- **Rejim:** `dravo-mode.js`-ə üçüncü rejim `hybrid` əlavə olunur. Footer-dəki Ekran menyusu, Alt+M (Advanced → Hibrid → Minimal) və `dravo_mode` aləti üç seçimli olur.
- **Görünüş:** yuxarıdakı quruluş CSS ilə qurulur və slotlara bağlanır. Gizlətmə yalnız CSS ilədir, Advanced dəyişmir.
- **Studiyalar:** Hibrid-də studiyalar səhnə sahəsində açılır, öz panelləri sağ panel yerinə düşür.

### H3: Vahid dizayn sistemi (UI framework)
**Vəziyyət (2026-12-22): nüvədə quruldu.** `app/dravo/ui.js` + `ui.css` (düymə, menyu, tab, seçim), shadcn dizayn dili, Tailwind götürülmədi. Studiyaların öz panelləri hələ öz görünüşündədir.

- **Hazır framework:** Tailwind CSS və shadcn/ui (hər ikisi MIT). shadcn React üçündür, Dravo-nun nüvəsi isə sadə JS-dir. Ona görə nüvədə shadcn-in dizayn dili götürülür: tokenlər, radius, boşluqlar, komponent görünüşü (button, input, select, tabs, dialog, menu, tooltip, switch, slider, card). Factory React-dir, orada shadcn komponentləri birbaşa işləyə bilər. Tailwind-in token və utility qatı kimi götürülüb-götürülməyəcəyi bu mərhələdə qərarlaşdırılır.
- **Vahid elementlər:** bir komponent dəsti (`app/dravo/ui/`) olur, nüvə və bütün plugin-lər eyni düymə, menyu, panel, dialog və sürgüdən istifadə edir.
- **Şrift:** bir şrift ailəsi (Inter, öz serverimizdən) və bir tipoqrafiya şkalası: ölçülər, qalınlıqlar, sətir hündürlüyü, rəqəmlər üçün `tabular-nums`. Studiyalardakı başqa şriftlər (məsələn Render-in JetBrains Mono-su) yalnız lazım olan yerdə qalır.
- **İkonlar:** H1-in iki dəsti hər yerdə eyni ölçü və xətt qalınlığı ilə göstərilir.
- **Tokenlər:** bir `dravo-tokens.css` faylı: rənglər, səthlər, radius, boşluqlar, şrift, kölgə, ikon ölçüləri və hərəkət. `--sg-*` adları alias kimi qalır. Realistik-in mövcud olmayan tokenləri düzəlir.
- **Studiyalara çatdırma:** hər studiya origin-inə `/@dravo/tokens.css` verilir. Embed CSS-lər hex əvəzinə tokenlərdən istifadə edir.
- **Bir protokol:** `.dv-ext` və `.sg-cad` bir çərçivə hostunda birləşir. Theme, lang, verb (undo, redo, select, move, orbit, pan, frame, export) və state bir qayda ilə ötürülür.
- **Hibrid-də gizlənən studiya təkrarları:** Factory header-i, AI-ı və ixracı; Render-in AI paneli və dialoqları; CAD söhbəti; Sculpt-un öz zolağı (onun ortaq düymələri Dravo-nun toolbar-ına keçir).

### H4: Tək starter, tək loader
**Vəziyyət (2026-12-22): əsasən quruldu.** Bir başlanğıc səhifəsi, 8 kart, hər kart öz iş rejimini açır. Qalıb: Render Studio-nun öz mühit seçimi ekranı (o repo ayrıdır) və səhnə bölgüsü.

- **Başlanğıc səhifəsi:** bir dənə qalır. Kartlar = iş rejimləri. «Studiyalar» sütunu və təkrar seçimlər çıxır.
- **Render** birbaşa açılır, mühit seçən starter-i keçilir. Mühiti sub-header və ya AI seçir.
- **Bir loader:** Dravo-nun ripple loader-i. Studiyaların öz loader-ləri gizlənir.
- **Səhnə bölgüsü:** layihənin içində səhnələr (Model, Plan, Render, Sculpt …) sağ paneldəki Səhnələr tabında və sub-header-də olur.

### H5: Peşəkar 3D səhnə (üç rejimin hamısında)
**Vəziyyət (2026-12-22): quruldu.** `app/dravo-look.js`: fon, mühit işığı, toxunma kölgəsi, SSAO, solan sonsuz tor; Peşəkar / Klassik; zəif GPU-da yüngül variant. Qalıb: parlayan seçim konturu. Realistik-də iki köhnə səhv düzəldi: path tracing-in səması tərs idi (işıq aşağıdan gəlirdi) və hazırlıq vaxtı dəyişən model şəklə düşmürdü.

«Dravo Look» feature-i nüvənin renderer-inə hook-larla qoşulur (`view.drawHooks`, `scene`):
- **Fon:** gradient və yüngül vinyet; üfüqdə solğunluq (fog).
- **İşıq:** mühit işığı (`RoomEnvironment` PMREM) və tone mapping (AgX və ya ACES). Günəş işığından yumşaq kölgə və yerə toxunma kölgəsi (contact shadow).
- **Ambient occlusion:** SSAO və ya GTAO.
- **Tor:** böyük və kiçik xətləri seçilən, kənarlara doğru solan sonsuz tor; eksenlər də solur.
- **Kənarlar və seçim:** incə, hamarlanmış kənar xətləri və parlayan seçim konturu.
- **Ölçüləmə:** MSAA və ya SMAA; daha zərif görünüş kubu.
- **Seçim və performans:** Tənzimləmələrdə «Səhnə: Peşəkar / Klassik» seçimi və zəif GPU-da avtomatik yüngül rejim.

### H6: Dravo AI, aparıcı
**Vəziyyət (2026-12-22): quruldu.** Alətlər iş rejiminə görə gedir; `read` / `edit` / `destructive`; `viewport_snapshot`, `problems_list`, `help_search`, `start_page`, `set_snap`, `set_language`; pulsuz statik audit: `node devshell/ai-audit.mjs`. Qalıb: canlı söhbətlə yoxlama və eval (pulludur, icazə ilə), default model (qərar sizindir).

- **Alətlər manifestdən gəlir.** Hər sorğuya yalnız aktiv iş rejiminin alətləri və prompt-u gedir, ortaq alətlər həmişə gedir.
- **Təhlükəsizlik sinifləri:** `read`, `edit` və `destructive`. `destructive` (məsələn sil, təmizlə, paket) təsdiq istəyir.
- **Yeni alətlər:**
  - `viewport_snapshot`: AI səhnənin şəklini çəkib öz işini yoxlayır;
  - `problems_list`, `start_page`, `set_language`, `snap` / `collide`;
  - kömək mövzuları AI-a kontekst kimi verilir.
- **Plugin auditi:** `node devshell/ai-audit.mjs <plugin>` əmri.
  1. **Statik yoxlama:** schema, təsvirlər, prompt-un hər aləti adlandırması, digər plugin-lərlə ziddiyyət.
  2. **Eval:** «mətn və ya şəkil → gözlənilən alət çağırışları» halları, Claude ilə işlədilir (pullu, hər dəfə icazənizlə).
  3. **Nəticə:** plugin yalnız auditdən keçəndə aktiv olur. Hesabat plugin ilə saxlanılır.
- **Model:** aparıcı üçün daha güclü model (`claude-opus-5-5`, adaptive thinking) seçimi. Default qərarı sizindir.
- **Düzəliş:** `set_theme` xətası.

### H8: Bir səhnə: studiyalar ortaq səhnəyə köçür
**Vəziyyət (2026-12-22): hazırdır.** Sculpt, Render, Factory və Kitchen Dravo-nun bir səhnəsində işləyir. Köhnə ayrı ekranlar yalnız Addon menyusunda qalır.

- **Dravo Sculpt** artıq ayrı paketdir (`app/dravo/addons/sculpt/`) və modelin öz obyektləri üzərində, Dravo səhnəsində işləyir: göndərmə və qaytarma yoxdur. Fırçalar nüvənin mühərrikidir (`mesh/sculpt.js`, `mesh/paint.js`); paketin öz mühərriki (`engine.js`) 8 hazır forma düzəldir, obyekti yonmaq üçün xırda üçbucaqlara bölür (kənarlar iti qalır) və Dravo AI-ın vuruşlarını çəkir.
- **Dravo AI:** 8 alət (`sculpt_state`, `sculpt_base_mesh`, `sculpt_stroke`, `sculpt_paint`, `sculpt_detail`, `sculpt_start`, `sculpt_brush`, `sculpt_finish`), koordinatlar modelin metrlərindədir.
- **Köhnə Mesh Editor studiyası** paket olanda yalnız Addon menyusunda (görünüş açarında ancaq açıq olduğu müddətdə) qalır (AI alətləri və sağ klik əmri olmadan). Paket olmasa, əvvəlki kimi işləyir.
- **Nüvədə:** yonma zamanı orbit, sürüşdürmə və yaxınlaşdırma işləyir; başqa alət yonmanı özü bağlayır; realistik görünüşdə açıq obyektin ətrafı solğunlaşmır.
- **Dravo Render** ayrı paketdir (`app/dravo/addons/render/`) və Realistik görünüşdə, modelin öz səhnəsində işləyir: göndərmə yoxdur. Öz mühərriki (`engine.js`, three.js-siz, Node-da yoxlanır) modelin ətrafında mühit qurur (studiya, şəhər, meşə, dağ, dəniz), günün saatına görə işıq, kamera yerləri və video yolları verir. Mühit modelə və fayla yazılmır.
- **Render: Dravo AI** 5 alət: `render_state`, `render_set`, `render_camera`, `render_picture`, `render_video`. Paket olanda köhnə Render Studio yalnız Addon menyusunda qalır (AI alətləri olmadan); paket olmasa, əvvəlki kimi işləyir.
- **Realistik nüvəsinə əlavə** (`dravo-realistic.js`): `setLight`, `setWorld`, `shoot` (istənilən ölçüdə son keyfiyyətli şəkil). Çıxanda modelin öz günəşi və kölgə ayarı qaytarılır; materialın şəkli gec gələndə izlənən səhnə yenidən qurulur; günəşin istiqaməti mərkəzdən uzaq modeldə də düzgündür.
- **Dravo Factory və Dravo Kitchen** bir paketdir (`app/dravo/addons/factory/`, Addon menyusunda iki addon). Bir panel 7 məhsul düzəldir: qapı, pəncərə, vitraj, fasad, pilləkən, mebel, mətbəx.
  - **Mühərrik:** məhsulların mühərriki 3DGEN-Factory-nin öz kodundan (yalnız oxunur) Dravo serverində yığılır (`engine-build.mjs`, `studio-entry.js`) və ilk istifadədə yüklənir. `DRAVO_FACTORY_DIR` yoxdursa, paket görünmür.
  - **Məhsul parametrik qalır:** parametrlər yerləşdirmənin öz üzərində (`dravo.factory` mətnləri), yəni model faylında saxlanılır. Dəyişiklik eyni yerdə, bir undo addımı ilə olur. Nüsxələr bir-birindən asılı deyil.
  - **Seçimdən:** çəkilmiş I, L, U forması mətbəxə, qapı və ya pəncərə yeri məhsula çevrilir; mənbə silinmir, gizlədilir.
  - **Hesabat:** sex vərəqləri PDF və CSV, məhsul siyahısı və istehsal ortaq hesabat sistemindədir. Qiymətlər nümunədir.
  - **Dravo AI:** 8 alət: `factory_state`, `factory_designs`, `factory_materials`, `factory_make`, `factory_change`, `factory_cabinets`, `factory_production`, `factory_save`.
- **Nüvəyə əlavə** (`dravo-core.js`): `insertGlb`-də `over` (mövcud yerləşdirmənin içində yenidən qurmaq).

Hər studiyanın əsas funksiyası ortaq three.js 3D səhnəsində (və ortaq CAD səhnəsində) addon kimi işləyir; iframe-lər Hibrid-də bağlanır. Hər studiya öz paketində (`addons/<id>/`) öz mühərrikini saxlaya bilər; mühərrik ortaq səhnənin obyektləri ilə işləyir və nəticəni oraya yazır. Sıra: Sculpt → Render (işıq, mühit, material, şəkil) → Factory/Kitchen (parametrik məhsullar). Hər addım ayrıca planlanır və təsdiqlənir.

### H9: 3DGEN-in bölünməsi: yüngül BIM və ayrıca addon-lar
**Vəziyyət (2026-12-23): qismən.** Metal ayrı addon-dur (öz mühərriki ilə), BIM ayrı paketdir. `dgen_bridge.py` bölünüb (birinci addım).

**Birinci addım, `dgen_bridge.py`-nin bölünməsi (2026-12-23): hazırdır.** `engin/3dgen-ai/server/dgen_parts/`, hər işə bir fayl:

| Fayl | İşi | Hansı addon üçün |
|---|---|---|
| `core.py` | mühərriklə əlaqə, layihə, GLB və IFC | hamısı |
| `architecture.py` | divar, açılış, otaq, döşəmə, vitraj fasad, mərtəbə əlavəsi | yüngül BIM |
| `frame.py`, `seismic.py` | karkas və planla yoxlaması, AzDTN 2.3-1 | yüngül BIM |
| `elements.py` | seçilmiş elementin oxunması və dəyişdirilməsi | yüngül BIM |
| `report.py` | hesabat və ilkin kəmiyyətlər | yüngül BIM, Smeta |
| `roof.py` | damlar | Eksteryer və dam |
| `drafting.py`, `cad.py`, `sheets.py` | plan, kəsik, fasad; 2D CAD; vərəqlər və PDF | Dravo CAD |

- `dgen_bridge.py` yalnız hissələri birləşdirir: `Bridge` sinfi və köhnə adlar oradan gəlir, ona görə `app.py`, `agent.py` və digərləri dəyişməyib.
- Kod yenidən yazılmayıb, bütöv bloklarla köçürülüb.
- **Yoxlama:** həqiqi mühərrikdə 115 addımlıq ssenari `Bridge`-in bütün metodlarını çağırır. Yeni kodun cavabları köhnə kodun cavabları ilə bayt-bayt eynidir.
- `server/test_dgen_parts.py`: çatmayan import, iki hissədə eyni metod və ya olmayan metodun çağırılması testdə dərhal görünür.
- **Mühərrikin öz xüsusiyyəti (bölünmədən əvvəl də var idi):** eyni model üçün divar həcmi hər işə salmada bir az fərqlənir (106,91–106,94 m³, təxminən 0,03%). Səbəbi C# mühərrikindədir, araşdırılmayıb.

**Smeta (2026-12-23): öz paketi, `app/dravo/addons/smeta`.** BIM panelindən tab, hesabat və AI aləti çıxdı; Dravo BIM bu paket olmadan da açılır, layihə ZIP-indəki smeta qalır. Panel: Smeta · Qiymətlər · Ayarlar (qiymət siyahısı ilk dəfə Dravo-da redaktə olunur; Excel, Word və CSV-dən götürülür). Serverdə dəyişiklik yoxdur: `cost/*` marşrutları BIM paketinin müştərisi ilə (`use('bim').request`) çağırılır. Tapılanlar:

- Qiymət sətri olmayan element növləri (mişar daşı divarlar) smetaya düşmürdü: indi paneldə görünür və qiymətə bağlanır.
- Mühərrik 0 qiymətli işə də `priced: true` deyir: nəyin çatmadığını `estimate.js` (`gaps`) hesablayır; qiymətsiz cəm "smeta" adlandırılmır.
- Üçüncü valyutadakı siyahı çevrilmir (EUR rəqəmi AZN sayılır): panel, hesabat və AI bunu deyir.
- Mühərrik silinən bağlantını binada saxlayır: yerində boş qayda qalır (`clearGone`).
- Dəyəri silinən sərf norması işi smetadan səssiz çıxarır: panel boş norma qəbul etmir (0 yazmaq olar).
- BIM serveri kənardan işə salınıb sonra dayananda Dravo onu işləyir sayırdı və yenidən başlatmırdı (502): `bim/server.mjs` indi hər sorğuda yoxlayır, panel səbəbi və "Yenidən cəhd et" düyməsini göstərir.

**Qalıb:** digər hissələrin öz addon paketi və endpoint-ləri (Dravo CAD, Ərazi, Eksteryer və dam, Plan oxuma, Analiz). `sources.json` paneldə redaktə olunmur (hesaba təsir etmir).

3DGEN bütöv köçürülmür, hissələrə ayrılır. Mənbələr: `engin/3dgen-engine` (C# mühərrik, 19 modul, 856 əmr, 345 sorğu) və `engin/3dgen-ai` (Python server, veb UI). Hər iki repo yalnız oxunur, onlarda dəyişiklik yalnız ayrıca icazə ilə edilir.

- **Yüngül BIM (nüvə addon).**
  - Mühərrikdən: `architecture` + `structure` (beton karkas) + `drafting`. Mühərrikdə bunun hazır məhsul siyahısı var: `products/dgen-architecture-structure.json`.
  - Serverdən: bina qurmaq (`dravo/design`, `house/build`, `concept/build`), plan generatoru (layout_solver, house_designer), AZ normaları, IFC, element redaktəsi, `state`/`report`.
- **Ayrıca addon-lar.**
  - **Metal Factory:** `steel` modulu, polad karkas, anbar, anqar, qüllə, bağlantılar, kəsim siyahısı, SDNF.
  - **Dravo CAD:** çertyojlar, vərəqlər, 2D CAD redaktoru.
  - **Smeta:** `cost` modulu, `cost.py`, `smeta.js`.
  - **Ərazi:** `civil` + `sitework` + `site_*` + xəritə.
  - **Eksteryer və dam:** `exterior*`, `roofs.py`.
  - **Planı oxumaq:** `planread/*` (PDF və ya şəkildən bina).
  - **Konstruksiya hesabı:** `analysis` (FEA, EN 1993) və `rebar`.
  - **Mühəndis sistemləri:** `mep`.
  - **4D planlama:** `planning` + `phases`.
  - **Toqquşma yoxlaması:** `clash`.
  - **Taxta konstruksiya:** `wood`.
  - **Lift və eskalator:** `transport`.
  - **AI şəkillər:** `ai_images.py` (pulludur, Dravo Render ilə birləşə bilər).
- **Çıxanlar (Dravo-da artıq var):**
  - `studio` modulu və `sketchStudio.js`: sketch alətləri;
  - viewport (`scene3d.js`);
  - path tracer və render paneli (təxminən 45 MB): Realistik və Dravo Render var;
  - chat UI, agent döngüsü, `voice.py`: Dravo AI var. Mühərrik alətləri Dravo AI-a addon alətləri kimi verilir.
  - `furniture`: Dravo Factory var.
- **Çətin yer (2026-12-23-də həll olundu):** `dgen_bridge.py` (2683 sətir) memarlığı, karkası (beton və polad), damları, çertyojları və seysmik yoxlamanı bir sinifdə saxlayırdı. İndi bunlar `dgen_parts/` hissələrindədir.

### Render, Material və AI: böyük yeniləmə (2026-12-24)
**Vəziyyət:** hazırdır. Test dəsti keçir, hamısı brauzerdə görülüb. İş qovluğu `D:\Dravo-Standalone`-dur; git, testlər və sənədlər `D:\sketchgen`-dədir.

**Naxışlı materiallar (SketchUp kimi)**
- 172 material: kərpic, plitə, taxta, daş, kirəmit, metal, parça, zəmin. Adları dörd dildədir. Kod: `app/render/patterns.js`, `pattern-materials.js`; tekstura ayrıca worker-də çəkilir (`tex-async.js`, `tex-worker.js`).
- Hər boyanın öz bucağı, ölçüsü, rəngləri və başlanğıc nöqtəsi var (`render/materials.js`, `variantId`). Eyni material iki divarda fərqli ola bilər.
- Material paneli: `app/dravo-materials.js`, məntiqi `app/dravo/materials.js`. Kəsikdə hər materialın öz ştrixi var. GLB naxışı şəkil kimi aparır. OBJ, FBX və USD hələ yalnız düz rəng yazır.

**Dravo Render: çəkilmiş yox, real yerlər**
- 28 yer 360° fotodur (Poly Haven, CC0; dördü Bakıdır). Siyahı: `addons/render/engine.js`, `WORLDS`. Studiya yeganə fotosuz yerdir. Fayllar `modules/places`-dədir (git-də deyil), onları `devshell/places/bake.py` hazırlayır.
- Foto ilə model arasındakı məsafə doludur: torpağın yaxın detalı, ot, çiçək, daş, kol və iki sıra ağac (`flora.js`). Modelin altı onun öz izinə görə boşalır, boş səhnə isə tam örtülüdür.
- Hava: açıq, qış, qar, yağış, duman və gecə. Hava seçiləndə ona uyğun yer özü gəlir (`placeAt`). Damda qar, düz yerdə su, gecə otaqlarda işıq olur (`cover.js`, `weather.js`, `fall.js`).
- "HDRI yüklə": istifadəçinin öz `.hdr`, `.exr` və ya 360° şəkli ölçülür, düzləşdirilir və oturdulur (`own.js`, `measure.js`, `own-worker.js`).
- Kamera 50 m-dən, 1,65 m hündürlükdən baxır. Heç bir kamera, dron da, bu dairədən çıxmır (`circleOf`, `keepIn`). Path trace fırlatmanı saxlamır: hərəkət edəndə canlı görünüş gəlir.
- **Bakı:** bulvar, İçərişəhər, buxta və gecə. Relyef real hündürlük xəritəsindən, 5331 bina və sahil OpenStreetMap-dandır (ODbL: ad paneldə göstərilir). Məşhur binalar ayrıca qurulub (`devshell/places/baku/landmarks.js`).
- Render Studio-nun öz səhnələri silinmədi: qüsurları düzəldi (qara zəmin, şəhər qaydalarının başqa səhnələrə keçməsi, səhnə dəyişəndə modelin yerində qalmaması).

**Dravo AI: Claude-un yeni bacarıqları**
- `build_shape`: hissəni resept üzrə bağlı bərk cisim kimi qurur (`ai/shape.js`). Ölçülər adlı ola bilər; resept saxlanılır və sonra dəyişdirilir (`shape_recipe`).
- `check_model`: hissəni real əşya kimi yoxlayır: kütlə, ağırlıq mərkəzi, dayanıb-dayanmaması, ən nazik divar, deşik (`ai/check.js`). `settle_objects` cisimləri ağırlıq qüvvəsi ilə yerə oturdur.
- İxrac: STL, 3MF və dəqiq üzlü STEP. STEP-də yiv sadə silindr kimi yazılır və bu deyilir.
- Çertyojdan 3D-yə: `place_reference` şəkli real ölçüdə qoyur, `make_material` şəkildən material düzəldir, `make_lods` yüngül nüsxələr yaradır.
- Uzun iş: `work_plan` addımları söhbətdə göstərir. Söhbət yalnız uzanır, səhnənin isə yalnız dəyişən hissəsi göndərilir (`ai/history.js`). Bu, keşi və xərci qoruyur.
- `DRAVO_AI_EFFORT` Claude-un nə qədər dərindən işləyəcəyini seçir (susmaya görə `high`). Real Claude ilə pullu sınaq edilməyib: alətlər saxta cavablarla yoxlanılıb.

**Kiçik ekran:** telefonda başlığın düymələri bir-birinin üstünə düşmür, panel açılanda səhnə alətləri çəkilir, dillər başlanğıc səhifəsində öz sətrindədir.

**Testlər:** yeni `test-dravo-make.mjs`, `test-dravo-render.mjs`, `test-dravo-materials.mjs`; genişləndi: `test-dravo-kernel.mjs`, `test-dravo-server.mjs`.

### H10–H16: istifadəçinin yeni istiqamətləri (2026-12-23)
**Vəziyyət:** H10 hazırdır (2026-12-23, aşağıda). Qalanları plandır. Sıra asılılığa görədir: hər mərhələ ondan əvvəlkinə söykənir.

| Mərhələ | Hazır olan | Çatmayan | Nə vaxt bitmiş sayılır |
|---|---|---|---|
| **H10. Layihə faylı bütövdür** (H15 və H16 üçün təməl) | Dravo faylı 3D modeli və addon parametrlərini saxlayır | BIM binası faylda deyil, mühərrikdədir, orada isə bir bina olur. Boş layihədə də Smeta mühərrikdəki binanı hesablayır | iki layihə növbə ilə açılır, hərəsində öz binası, vərəqləri və smetası olur; fayl başqa kompüterdə də açılır |
| **H11. Dravo Ərazi** (addon) | 3DGEN: `site_tools.py`, `site_geo.py`, `siteMap.js` (sahənin ölçülməsi, ünvan, şimal, günəş, qonşu binalar) | paket, panel, ortaq səhnəyə relyef və qonşular; xəritə açarı istifadəçinindir | ünvandan sahə, relyef və qonşular Dravo səhnəsində, ev sahədə yoxlanılır |
| **H12. Dravo Concept** (həcmdən konstruksiya) | `bim/concept.js` həcmi sabit mərtəbə hündürlüyü ilə kəsir: ən böyük kontur plan, qalanları çıxıntı olur | mərtəbə səviyyələrini, damı, terrası, konsolu, boşluğu və maili divarı həcmin özündən oxumaq; karkası bütün mərtəbələrin həcminə görə yerləşdirmək | sınaq həcmləri (pilləli, konsollu, atriumlu, maili damlı) düzgün mərtəbə, dam və karkas verir; oxunmayan yer deyilir |
| **H13. Dravo Interior** (otaq-otaq) | Factory: parametrik mətbəx, üslublar, çəkilmiş tezgahdan mətbəx; BIM: otaqlar, qapı və pəncərələr | otağı oxuyub avtomatik yerləşdirmə: keçidlər, iş üçbucağı, pəncərə altı, su və havalandırma. Mətbəxdən başlanır, sonra hamam, yataq otağı, qonaq otağı | planda mətbəx seçilir, 2–3 variant yaranır, hər biri qaydalarla yoxlanılır və parametrik qalır |
| **H14. Dravo Styler** | 3DGEN-də üslublar yalnız AI şəkil üçündür (`ai_images.py`) | üslub kitabxanası: dam, pəncərə nisbəti, material, bəzək və rəng qaydaları, nümunə şəkilləri; binaya və Render materiallarına tətbiq. Model özü "təlimləndirilmir": bilik qaydalar və nümunələrlə verilir | bir ev 5–6 üslubda, həndəsə və material birlikdə dəyişir; nəticə istinad şəkilləri ilə müqayisə olunur |
| **H15. Backend, profil, giriş** | yoxdur: Dravo yalnız bu kompüterdə işləyir | hesab, bulud layihələri və versiyalar, hüquqlar, ehtiyat nüsxə, AI xərcinin limiti | iki istifadəçi bir-birinin layihəsini görmür; layihə başqa kompüterdə açılır; bərpa sınaqdan keçib |
| **H16. Marketplace** | yoxdur | vitrin (Dravo Render şəkilləri), layihə paketi, lisenziya, moderasiya, ödəniş | bir layihə satışa qoyulur, alınır və alıcıda tam açılır |

**H10 necə işləyir**
- Dravo faylı binanı özündə saxlayır: `model.ext.building` = mühərrikin `.dgen` paketi, versiyası, vəziyyətin izi (`stamp`) və layihənin yaddaşı (tapşırıq, qeydlər). 10×8 m-lik iki mərtəbəli ev faylda təxminən 33 KB tutur, 298 polad element və 474 lövhə ilə birlikdə 1,6 MB. Faylın addon məlumatı üçün yeri 4 MB-dan 24 MB-a qalxıb; yer çatmasa, bu deyilir.
- Mühərrikdə yenə bir bina olur, amma hər səhifə öz binasını "tutur": sorğular `X-Dravo-Hold` açarı ilə gedir. Başqa pəncərə mühərriki tutubsa, cavab 409 olur və səhifə öz binasını yenidən açır. Kod: `addons/bim/building.js`, mühərrikdə `dgen_parts/holding.py`.
- Heç bir faylda olmayan bina itmir: son 10-u kənara qoyulur və BIM panelində "Bu layihəyə gətir" ilə qaytarılır.
- Yoxlanılıb: iki layihə növbə ilə açıldı, hərəsində öz mərtəbələri, vərəqləri və həcmləri oldu; CAD-da çəkilən divar fayla və səhnəyə düşdü; ikinci pəncərə mühərriki tutanda birinci öz binasına qayıtdı. Başqa kompüter sınağı yoxdur: əvəzinə fayl mühərrikdən silinmiş binanı tam bərpa edir (eyni elementlər, eyni id-lər).
- **H16 üçün qeyd:** faylın yaddaşında sifarişçinin tapşırığı (büdcə, ailə) ola bilər. Layihə paylaşılanda və ya satılanda bu hissə çıxarılmalıdır.

- **AI modelləri (ayrıca kiçik iş):** `devshell/ai-gateway.mjs` indi `claude-sonnet-5-5` ilə işləyir; `DRAVO_AI_MODEL` ilə dəyişir. Yeni modelə keçid bir sınaq dəsti ilə yoxlanır (pulludur, icazə ilə). Ağır işə güclü, sadə işə sürətli model.
- **H9-un qalan bölünmələri** (Dravo CAD, Eksteryer, Plan oxuma, Hesab) bunların arasında, lazım olduqca gedir: Eksteryer H14-dən, Plan oxuma H13-dən əvvəl.
- **İstifadəçinin qərarları:** backend harada yerləşəcək (H15); ödəniş sistemi, komissiya və müəllif hüququ şərtləri (H16).

### H7: Qərar
**Vəziyyət (2026-12-22):** istifadəçinin tapşırığı ilə vahid rejim Hybrid seçildi və susmaya görə açılır. Advanced və Minimal silinməyib.

Üç rejim (Advanced, Hibrid, Minimal) yan-yana sınanır. Hansının qalacağına və hansının nə olacağına birlikdə qərar veririk. Qalmayan rejimin kodu ondan sonra təmizlənir.

---

## 4. Məhdudiyyətlər
- **3DGEN-Factory** repo-su yalnız oxunur, ancaq razılaşdırılmış körpü əlavələrinə icazə var. **Renderer** repo-sunda yalnız əlavə etmək olar, commit yoxdur. Studiyaların ortaq düymələrə (verb) cavab verməsi üçün körpü fayllarına (`src/host/dravoBridge.js`) kiçik əlavələr lazımdır. Hər biri üçün ayrıca icazə lazımdır.
- Advanced dəyişmir: bütün Hibrid gizlətmələri yalnız `html[data-dravo-mode="hybrid"]` altında işləyir.
- Testlər hər mərhələdə: Dravo kernel və server testləri; nüvə dəsti əvvəlki kimi 18 / 19 qalmalıdır.
