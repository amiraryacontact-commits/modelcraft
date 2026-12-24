# Dravo — foundation auditi (2026-12-20)

Məqsəd: AI Render, AI Kitchen, AI Factory və sonrakı böyük modullar əlavə olunmazdan əvvəl tətbiqin bütün tərəflərini
peşəkar istifadəçi gözü ilə və kod səviyyəsində yoxlamaq, bir-birinə qarışmayan, AI ilə tam idarə olunan çoxfunksiyalı
tətbiq üçün möhkəm təməl planı vermək.

Necə yoxlandı: tətbiq brauzerdə sıfırdan açıldı (başlanğıc ekranı, modelləmə, dil, ekran ölçüsü, tənzimləmələr, iş sahələri),
bu sessiyada Dravo AI → Dravo BIM → Dravo CAD → smeta → vərəqlər → paket → realistik render axını real sorğularla işlədildi,
front-end və server kodu ayrıca audit edildi.

---

## 1. Ümumi qiymət

| Sahə | Qiymət (10) | Qısa |
|---|---|---|
| Modelləmə nüvəsi (ModelCraft) | 8 | Yetkin, sürətli, test olunub; Dravo-ya aid deyil, miras |
| Dravo AI (agent) | 6 | Bütün axını idarə edir, amma dayandırma, irəliləyiş, xərc nəzarəti, undo qrupu yoxdur |
| BIM / CAD inteqrasiyası | 6 | İşləyir və sinxrondur; bağlantı vəziyyəti fayla yazılmır, iki ayrı AI söhbəti var |
| UI / UX ardıcıllığı | 4 | Üç paralel naviqasiya, AZ/EN qarışığı, üzən panellərin toqquşması, kiçik ekran |
| Arxitektura (Dravo qatı) | 4 | Modul müqaviləsi yox: qlobal obyektlər, DOM yamaqları, polling, CSS toqquşması |
| Server / əməliyyat | 5 | Təhlükəsizlik yoxlamaları var; tək fayl, konfiqurasiya `.env`-də, job növbəsi yox |
| Çatdırılma (build/release) | 3 | 182 ayrı JS faylı, CDN asılılığı, Dravo faylları üçün prod yolu aydın deyil |

---

## 2. İstifadəçi kimi tapılan iradlar (UI/UX)

### Kritik
1. **Üç paralel naviqasiya sistemi.** İş sahəsi menyusu (Model/Mesh/Əyri/UV/Sculpt/Shading/Animate/Render/Sheets),
   başlıqdakı modul düymələri (Realistik, BIM) və BIM görünüş açarı (Eskiz/Model/CAD/Realistik) eyni şeyi müxtəlif
   yerlərdən idarə edir. "Render" iş sahəsi, "Realistik" və gələcək "AI Render" üç ayrı giriş olacaq. Yeni hər modul
   başlığa daha bir düymə əlavə etsə, başlıq dağılacaq (hazırda başlıqda 22 düymə var, 10-u adsız ikon).
2. **Dil qarışığı.** AZ rejimində görünən 254 idarəetmənin 167-sinin ipucu ingiliscədir; sağ panel ("Groups",
   "Section box on", "Fit to selection"), outliner mətni, status sətri ingiliscə. EN rejimində isə Dravo qatı (BIM paneli,
   Dravo AI, "Realistik", panel başlığı) azərbaycanca qalır. Tənzimləmələrdə xam açarlar görünür:
   `input.style.modelcraft`, `input.style.modelcraft.hint`.
3. **Üzən panellərin koordinasiyası yoxdur.** BIM paneli Dravo AI pəncərəsini örtür; görünüş açarı Realistik HUD-un
   yerinə düşürdü (düzəldildi); Dravo CAD-da Dravo BIM-in öz AI paneli ("AI · BIM Model") ilə Dravo AI iki ayrı söhbətdir —
   istifadəçi hansına yazacağını bilmir.

### Yüksək
4. **Başlanğıc ekranı məqsədə görə deyil.** Şablonlar vahidlərdir (mm/cm/m). Çoxmodullu tətbiqdə istifadəçi "Ev layihəsi
   (BIM)", "İnteryer / Mətbəx", "Mebel", "Zavod / sənaye", "Render" kimi niyyətlə başlamalıdır.
   Bərpa siyahısında hər şey "Untitled", mətn ingiliscə ("Last kept 37 minutes ago"); son layihələrdə məzmunlu fayllar
   "0 üz" göstərir, ad `Untitled.modelcraft`.
5. **AI-nin şəffaflığı.** Bir sorğu 10–25 addım və 1–2 dəqiqə çəkir, ekranda yalnız "⚙ …" sətri dəyişir: plan, addım
   siyahısı, dayandırma düyməsi, xərc/token göstəricisi yoxdur. AI-nin bir sorğusu Ctrl+Z ilə 11–25 dəfə geri alınır
   (hər `model.change` ayrı addımdır). Söhbət səhifə yenilənəndə itir.
6. **Kiçik ekran.** 1024 px-də iki yan panel ekranın ~60%-ni tutur, sol alət zolağı aşağıda kəsilir; panellər avtomatik
   yığılmır.
7. **Dravo funksiyalarının tənzimləməsi yoxdur.** AI (model, açar vəziyyəti, xərc limiti), BIM (Dravo BIM yolu/vəziyyəti),
   Realistik (material/HDRI qovluğu) yalnız `.env` ilə idarə olunur; istifadəçi UI-dan görə və dəyişə bilmir.

### Orta
8. Tənzimləmələr siyahısında adsız boş sətir; Ctrl+, kanvas fokusda olanda açılmır.
9. Bir ədəd yazanda (məs. `60004000`) heç bir xəbərdarlıq olmadan 60 km-lik düzbucaqlı yaranır — ağlabatan ölçü
   yoxlaması yoxdur.
10. Üç ikon sistemi (Tabler webfont, Bootstrap Icons, Dravo SVG) və Google Fonts CDN-dən yüklənir: oflayn/desktop
    rejimdə ikonlar və şrift itər, məxfilik baxımından da xarici sorğudur.
11. Yükləmə: 250 sorğu, 182 ayrı JS faylı (~5 MB), 4084 DOM node — lokalda 1.7 s, şəbəkədə çox yavaş olacaq.

---
## 3. Arxitektura iradları (Dravo qatı, kod)

**Əsas tapıntı:** ModelCraft nüvəsində istədiyimiz təməlin çoxu artıq var — Dravo qatı onu istifadə etmir.
Nüvədə: add-on yükləyicisi (`app/addons.js`: `activate/deactivate`, manifest, icazələr, `api.storage`, `api.t`,
`api.ui.panelTab`, `api.ui.busy` (ləğv siqnalı ilə), `api.jobs.run`, `api.renderEngines.register`, `api.tools.add`,
xəta izolyasiyası), AI alət reyestri (`app/agents.js`, 22 alət), undo qruplaşdırma (`app/addon-tools-mc.js` `foldSteps`),
add-on başına i18n. Üstəlik **mətbəx (`app/addons/cabinetcraft`) və zavod (`app/addons/factory`) add-on-ları artıq
mövcuddur** (default söndürülüb) — "AI Kitchen" və "AI Factory" sıfırdan yox, bunların üstündə qurulmalıdır.

### Kritik
1. **Dravo yalnız əllə redaktə olunan `devshell/index.html`-dən yüklənir** (41–54). PHP olan maşında server səhifəni
   `render.php` + `ui.inc`-dən qurur (`serve.mjs:109-120`), orada Dravo yoxdur → Dravo tamamilə yox olur; səhifəni
   yenidən render etmək də Dravo-nu silir. → Dravo bir manifestdən (və ya add-on kimi) yüklənməlidir.
2. **Modul müqaviləsi yoxdur.** Modullar qlobal obyektlərlə danışır (`window.dravoBim`, `dravoBimStudio`,
   `dravoRealistic`, `dravoRightPanel`, `dravoCad`, `dravoI18n`) və 150–400 ms gecikmələrlə bir-birini gözləyən
   sonsuz `setTimeout` dövrləri ilə başlayır — yükləmə sırası gizli və kövrəkdir.
3. **İki paralel AI alət reyestri; alət serverdə təyin olunur, klientdə icra olunur.** Nüvənin `agents.js` alətləri
   təkrar yazılıb (`serve.mjs:162-443`), sistem promptu alət adlarını və material id-lərini sərt yazır (`:136-160`),
   klient 480 sətirlik `if` zənciri ilə icra edir (`dravo-ai.js:294-781`). Yeni modul üç yerə toxunmalıdır.
4. **`three` kitabxanası izlənməyən nüsxə ilə əvəzlənir.** importmap `three`-ni `/assets/dravo-rt/three` (r187)
   qovluğuna yönəldir; o, git-ə daxil deyil, `vendor.json`-da yoxdur, THIRD_PARTY 0.186.1 deyir → bütün nüvə r187 ilə
   işləyir və təzə klonda 404 olur.

### Yüksək
5. **BIM vəziyyəti açıq fayla bağlı deyil.** Tək Dravo BIM xidmətinin modeli istənilən açılan fayla "mövcud BIM" kimi yapışır;
   bağlantı qrup adının prefiksi ilə tapılır; yeniləmədən sonra "eskiz" = bütün gizli obyektlər.
6. **Undo çirklənməsi.** Görünüş dəyişmələri `model.change`-dir (Ctrl+Z görünüşü dəyişir); AI-nin hər alət çağırışı ayrı addımdır.
7. **Nüvəyə yamaqlar.** `mc.tools.set` iki dəfə (sıra vacibdir), `host.setSel`, `view.draw` sarınıb; autosave dialoqu
   ələ keçirilib; üç sənəd-boyu `MutationObserver` hər DOM dəyişikliyində işləyir.
8. **700 ms-lik sorğu hər dəfə bütün modeli hash-ləyir** (`dravo-bim-studio.js`) — böyük modeldə yavaşlıq.
9. **Ləğv və vaxt limiti yoxdur:** AI dövrü, Anthropic sorğusu, BIM sorğuları. 24 addım bitəndə istifadəçiyə
   "Əməliyyat tamamlandı" deyilir — iş yarımçıq qalsa belə.
10. **i18n iki sistemdir və bir-birinə qarşı işləyir:** nüvədə `lang/az.json` (10 466 açardan 9 879-u tərcümə olunub),
    amma səhifə `locale:"en"` ilə qurulur, sonra `dravo-i18n.js` DOM-u skan edib 233 ifadəni dəyişir; Dravo modulları isə
    azərbaycanca sərt yazılıb.

### Orta
11. ~14 üzən səth, layout meneceri və z-index şkalası yoxdur (1…95 təsadüfi; üç element eyni yuxarı-orta nöqtədə).
12. CSS: `sketchgen-theme.css`-də 500 `!important`; bütün qatlar eyni `sg-` prefiksi (toqquşma artıq baş verib);
    `dravo-bim.css`-də 40 hex rəng, tünd tema üçün 1 qayda.
13. AI tətbiq əmrlərini DOM düymələrinə klikləyərək icra edir (`dravo-ai.js:738-761`).
14. Rəy kanalları dağınıqdır: `mc.print`, panel status sətirləri, AI baloncukları, brauzerin `confirm()`-i (nüvədə
    `ccConfirm` var). İki AI girişi yüklənir: nüvənin "Ask" qutusu və Dravo AI.
15. Dravo CAD körpüsü Dravo BIM-in DOM-una bağlıdır (`#toolbar [data-act]`, regex ilə ad dəyişmə) — versiyalı
    `postMessage` API lazımdır.
16. AI modeli serverdə sərt yazılıb; prompt keşi yoxdur.

### Aşağı
17. `sketchgen-*` adları, qarışıq localStorage prefiksləri (`cc-`, `sg-`, `dravo-`, `3dgen.`), təkrarlanan ikon köməkçisi,
    böyük fayllar (theme 2756, realistic 1134, ai 959 sətir).
18. Testlər yalnız `dravo-bim-concept.js`-i əhatə edir; AI alətləri, server qoruyucuları, studio vəziyyət maşını, i18n test edilmir.
19. Lisenziya: Dravo fayllarının 15-dən 12-də SPDX başlığı yoxdur; ikon paketinin lisenziyası yoxdur və adında üçüncü
    tərəf əmtəə nişanı ("SketchUp") var; `dravo-realistic.js` mənbəyi (sketch-render-ai) üçün provenance yazılmayıb.

---
## 4. Server, təhlükəsizlik, çatdırılma

### Kritik
1. **Bir pis URL dev serveri öldürür.** `serve.mjs:781` `decodeURIComponent` try/catch-siz: `GET /assets/x%E0%A4%A`
   → `URIError`, proses çıxır.
2. **Dravo heç bir render olunan səhifədə yoxdur** (bax 3.1): PHP-li maşın, sənədləşdirilmiş yenidən render və brauzer
   edisiyası (`edition.mjs:278`) — üçü də Dravo-suz səhifə verir.

### Yüksək
3. **`/cad/` altında açıq proxy (SSRF).** `rest = "//evil.example/x"` yol yoxlamasından keçir, `new URL(rest, BIM_URL)`
   → `http://evil.example/x` (yoxlandı). Cavab Dravo-nun öz origin-i ilə qayıdır, yəni yad HTML `/api/ai/claude`-ə çıxış alar.
   Düzəliş: `//` ilə başlayanı rədd et, fetch-dən əvvəl `target.origin === BIM_URL.origin` yoxla.
4. **Dravo BIM Dravo-nun origin-ində işləyir** (`/cad/` + `window.parent.document`): studiyadakı istənilən XSS Dravo-nun
   AI açarını xərcləyə və yaddaşını oxuya bilər. Düzgünü: ayrı port/origin + `postMessage` + `sandbox` iframe.
5. **LAN rejimi bütün qoruyucuları söndürür** (`DRAVO_AI_ALLOW_LAN=1`): Host yoxlaması da gedir → DNS-rebinding ilə açar
   xərclənə bilər. LAN-da host allow-list + sessiya tokeni lazımdır.
6. **Anthropic çağırışında timeout/retry yoxdur;** 429/529 birbaşa klientə ötürülür və çoxaddımlı layihə yarıda,
   səhnə yarı dəyişmiş halda dayanır.

### Orta
7. **Xərc nəzarəti:** model və `max_tokens: 4096` sərt yazılıb; `stop_reason: max_tokens` səssizcə "bitdi" sayılır;
   hər addımda sistem promptu + ~30 alət + səhnə + böyüyən tarixçə yenidən göndərilir, prompt keşi yoxdur, `usage`
   atılır — xərc görünmür.
8. **Prompt injection:** səhnə məlumatı (qrup adları, idxal fayl adları) sistem promptuna gedir; `clear_scene`,
   `delete_selection`, `bim_package` təsdiqsiz işləyir.
9. Uşaq proseslərə (`spawn`, PHP) bütün `process.env` — o cümlədən API açarı — ötürülür.
10. Proxy-lər 64 MB-a qədər gövdə qəbul edib cavabı tam yaddaşda saxlayır, paralellik limiti yoxdur, 413 əvəzinə bağlantı qırılır.
11. `vendor/dravo-rt` yenidən qurula bilmir (bax 3.4).
12. `/assets/dravo-pbr`, `/assets/dravo-hdri` Host yoxlamasız; `--host 0.0.0.0` ilə qovluqlar açılır.

### Aşağı
`/api/bim`-ə PUT/DELETE səssizcə GET olur; server xətaları sərt azərbaycanca; `_status` daxili URL-i qaytarır;
graceful shutdown, health endpoint, sorğu logu, başlanğıcda konfiqurasiya yoxlaması yoxdur.

### Çatdırılma
- Edisiya `app/`-ı kopyalayır, amma ikon paketi, `dravo-rt`, PBR/HDRI və bütün server marşrutları (`/api/ai/claude`,
  `/api/bim/*`, `/cad/`) qablaşdırılmır → statik paylanmada AI, BIM, CAD, realistik denoise yoxdur.
- `web/`, `windows/`, `android/`, `ios/` hələ də upstream README-lərdir (getcadcraft.com, "CadCraft Studio").

### Test və CI
- `serve.mjs`-ə toxunan test yoxdur (`cadTarget`, `mapUrl`, qoruyucular, SSRF, URIError).
- `test-modelcraft.mjs` 2 məlum xəta ilə qırmızıdır (biri float tolerans xətasıdır); miras CI işi bunlarda qırmızı olacaq.
- `security-audit.yml` `devshell/serve`-ə toxunan hər PR-ı bloklayır — yəni hər Dravo server dəyişikliyini.
- `origin` remote hələ `getcadcraft/modelcraft`-a baxır.

### Lisenziya və brend
- `NOTICE` hələ "ModelCraft … The Data Design Group", Dravo dəyişiklik bildirişi yoxdur (Apache-2.0 §4(b)).
- `TRADEMARKS.md`: "fork başqa ad istifadə etməlidir" — amma slug `modelcraft`, README (12), BUILDING (11),
  `index.html` (44) yerdə ModelCraft/CadCraft və getcadcraft.com.
- `sketchup-inspired-svg-icon-pack/` (722 fayl): LICENSE yoxdur, adında "SketchUp" (Trimble əmtəə nişanı) və
  "Claude-inspired" ifadəsi; THIRD_PARTY-də yoxdur. PBR/HDRI və `dravo-rt` üçün provenance yoxdur.

---

## 5. Hədəf arxitektura — "bir-birinə qarışmayan modullar"

Prinsip: **hər böyük imkan (BIM, CAD, Realistik, AI Render, AI Kitchen, AI Factory, …) bir "feature"-dir** və tətbiqə
yalnız bir müqavilə ilə qoşulur. Heç bir feature başqasının DOM-una, qlobalına, CSS sinfinə toxunmur.

```
app/dravo/
  kernel/        feature yükləyicisi (requires qrafı), event bus, layihə vəziyyəti, AI gateway klienti, job runner
  ui/            shell: slotlar (header, dock.left, top-center, panel.right, overlay), z-şkala, tokenlər, bildiriş/təsdiq
  features/
    bim/         addon.json · main.js (activate/deactivate) · tools.js (AI alətləri) · lang/*.json · bim.css
    cad/  realistic/  ai-chat/  welcome/
    render-ai/  kitchen/ (cabinetcraft üstündə)  factory/ (factory add-on üstündə)
server/
  config.mjs  http.mjs  router.mjs
  routes/  static · ai · bim · cad · health
  services/ anthropic (gateway) · bim-studio (adapter) · vendor
```

**Feature müqaviləsi** (nüvənin `app/addons.js` API-si üzərində):
```js
export default {
  id: 'kitchen', requires: ['bim'],               // yükləmə sırası qrafdan, timer-dən yox
  activate(api) {
    api.dravo.slots.dock.add({ group: 'kitchen', items: [...] });
    api.dravo.views.register({ id: 'kitchen', enter, leave });     // undo-dan kənar
    api.dravo.ai.tools.register({ name: 'kitchen_layout', group: 'edit', schema, labelKey, run, confirm: false });
    api.dravo.ai.prompt.add('kitchen', fragment);                   // yalnız aktiv olanda göndərilir
    api.dravo.project.data('kitchen');                               // fayla yazılan vəziyyət (xd['kitchen'])
    return () => { /* təmizlik */ };
  },
};
```

**Paylaşılan xidmətlər** (hər feature istifadə edir, heç biri təkrar yazmır):

| Xidmət | Nə edir |
|---|---|
| `slots` + layout meneceri | Mövqe, toqquşmadan qaçma, kiçik ekranda yığılma, z-şkala (`--z-hud/panel/overlay/modal`) |
| `views` | Eskiz / Model / CAD / Realistik / AI Render … — enter/leave hook-ları, undo-dan kənar |
| `ai` (gateway) | Tək söhbət səthi, alət reyestri, streaming, Stop, büdcə, prompt keşi, bir sorğu = bir undo addımı |
| `jobs` | Uzun işlər (BIM build, render, paket): irəliləyiş, ləğv, təkrar; xidmət başına növbə |
| `project` | Feature məlumatı model faylında; BIM `projectId`, versiya, eskiz id-ləri |
| `notify` / `confirm` | Bir bildiriş və təsdiq mexanizmi (`ccConfirm` üzərində) |
| `i18n` | Nüvə kataloqu, `dravo.<feature>.*` açarlar, sərt mətn qadağası (lint) |
| `bus` | Tipli hadisələr: `dravo:bim.built`, `dravo:view.changed`, `dravo:project.loaded` |

**Server tərəfi:** AI gateway (model feature başına konfiqurasiyadan, timeout, 429/529 retry, prompt keşi, usage logu,
sessiya büdcəsi) · job növbəsi (`POST` → job id, SSE ilə irəliləyiş) · xidmət adapterləri (`health/start/call`,
nəzarətli uşaq proses, allow-list env) · daxili mühərriklər ayrı origin-də · strukturlaşdırılmış log + açar redaksiyası.

---

## 6. Yol xəritəsi (prioritet sırası ilə)

**Faza 0 — təhlükəsizlik və sabitlik (1–2 gün)**
- URIError, SSRF (`//`), Anthropic timeout/retry, `max_tokens` truncation-u düzgün bildir, uşaq proses env allow-list.
- Dravo-nu `ui.inc`/`render.php`-ə köçür (səhifə generasiya olunsun, əllə redaktə yox).
- `dravo-rt` (three r187) `vendor.json`-a sha256 + lisenziya ilə; THIRD_PARTY yenilə.

**Faza 1 — təməl (kernel) (1 həftə)**
- `app/dravo/kernel`: feature yükləyicisi (nüvə add-on API-si üzərində), slot/layout meneceri, z-şkala, views, bus,
  notify/confirm, project data.
- AI: alət reyestri klientdə, server sadə proxy + gateway; Stop düyməsi, addım siyahısı, xərc göstəricisi,
  bir sorğu = bir undo addımı (`foldSteps`); söhbət layihə ilə saxlanılsın.
- i18n: `?lang=az` ilə render, `dravo.*` açarları `lang/*.json`-a, `dravo-i18n.js` DOM tərcüməçisi silinsin.

**Faza 2 — mövcud modulları köçür (1 həftə)**
- BIM, CAD, Realistik, Welcome, AI chat → `features/`. Qlobalları, timer-ləri, nüvə yamaqlarını, 700 ms poll-u götür.
- BIM vəziyyəti faylda; Dravo BIM-ə `projectId`; CAD ayrı origin + versiyalı `postMessage` API (Dravo BIM tərəfində).
- Dravo BIM-in öz AI paneli Dravo AI-ya birləşsin (bir söhbət).

**Faza 3 — UX (paralel)**
- Naviqasiya modeli: **Layihə növü** (başlanğıc ekranı niyyətlə: Ev/BIM, İnteryer/Mətbəx, Mebel, Zavod, Render) →
  **Görünüş açarı** (Eskiz/Model/CAD/Realistik/AI Render) → **Kontekst dock** (aktiv feature-un alətləri).
  Başlıq yalnız qlobal şeyləri saxlasın (fayl, dil, tema, tənzimləmələr, AI).
- "Dravo" tənzimləmə bölməsi: AI (model, açar vəziyyəti, büdcə), BIM (Dravo BIM yolu/vəziyyəti), Realistik (qovluqlar).
- Responsive: <1280 px-də panellər avtomatik yığılsın; ölçü sağlamlıq yoxlaması (60 km-lik düzbucaqlıya xəbərdarlıq).
- İkonlar/şriftlər lokal (oflayn), bir ikon sistemi.

**Faza 4 — yeni AI modulları (təməl hazır olandan sonra)**
- **AI Kitchen:** `cabinetcraft` add-on-u üzərində — AI otaq konturundan mətbəx planı, modullar, smeta.
- **AI Factory:** `factory` add-on-u üzərində — AI sex planı, avadanlıq yerləşdirməsi, axın.
- **AI Render:** `api.renderEngines` ilə qeydiyyat; realistik görüntüdən AI stilizə/upscale; job runner ilə.

**Daimi qoruyucular**
- Hər feature üçün Node testləri: alət sxemi ↔ icraçı uyğunluğu, studio vəziyyət maşını, server qoruyucuları
  (403/413/400/SSRF/URIError), mock Anthropic + Dravo BIM stub ilə kontrakt testi, bir e2e (eskiz → BIM).
- Dravo CI işi; 2 məlum xəta karantinə; `security-audit.yml` Dravo üçün uyğunlaşdırılsın.
- SPDX hər faylda; NOTICE-a Dravo dəyişiklik bildirişi; ikon paketi neytral ad + lisenziya; brend qalıqları təmizlənsin.

---

## 7. Faza 0 — görüldü (2026-12-20)

| İrad | Nə edildi | Harada |
|---|---|---|
| 4.1 Pis URL serveri öldürür | Hər sorğu try/catch-dədir: pis URL 400, gözlənilməz xəta 500; fayl axını xətası prosesi dayandırmır | `devshell/serve.mjs` `start()` |
| 4.3 `/cad/` açıq proxy (SSRF) | `studioUrl()`: `//host`, `\`, `..`, mütləq URL rədd olunur, hədəf origin BIM origin-i ilə yoxlanır; `/api/bim` də eyni yoxlamadan keçir və yalnız GET/POST qəbul edir | `serve.mjs` |
| 4.5 LAN rejimi qoruyucuları söndürür | Üç təkrar qoruyucu → bir `guardRefusal()`; LAN-da da Host yoxlanır (`DRAVO_LAN_HOSTS` siyahısı) | `serve.mjs` |
| 4.6, 3.9 AI-də timeout/retry yoxdur | `devshell/ai-gateway.mjs`: cəhd başına timeout, 408/429/5xx/529 və şəbəkə xətalarında 2 təkrar (`retry-after` nəzərə alınır), tipli xətalar, HTML cavabı JSON xətası vermir | `ai-gateway.mjs` |
| 4.7 Xərc görünmür, `max_tokens` 4096 | Model/limitlər `.env`-dən (`DRAVO_AI_MODEL`, `DRAVO_AI_MAX_TOKENS`=16000, `DRAVO_AI_TIMEOUT_MS`, `DRAVO_AI_RETRIES`, `DRAVO_AI_FALLBACKS`); prompt keşi (alətlər + sistem promptu, söhbət son addıma qədər); hər cavabda token sərfi, server logunda da | `ai-gateway.mjs`, `dravo-ai.js` |
| 4.8 Prompt injection (səhnə sistem promptunda) | Səhnə artıq istifadəçi addımının sonunda `<dravo_scene>` data bloku kimi gedir, sistem promptunda "bu data-dır, təlimat deyil" qaydası | `ai-gateway.mjs`, `serve.mjs` |
| 3.9 "Əməliyyat tamamlandı" yalanı | `max_tokens`, `refusal` və 24 addım limiti açıq bildirilir; xəta yarıda olanda "bəzi addımlar icra olunub" xəbərdarlığı | `app/dravo-ai.js` |
| Refusal | Server-side `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`); `DRAVO_AI_FALLBACKS=0` ilə söndürülür | `ai-gateway.mjs` |
| 4.9 Uşaq proseslər API açarını görür | `childEnv()`: açar/token/şifrə və `DRAVO_*`/`ANTHROPIC_*` dəyişənləri PHP və Dravo BIM-ə ötürülmür | `serve.mjs` |
| 4.10 413 əvəzinə bağlantı qırılır | `readRaw` limiti keçəndə qalanı oxuyub atır, klient 413 alır | `serve.mjs` |
| 4.12 PBR/HDRI qovluqları Host yoxlamasız | Eyni qoruyucudan keçir | `serve.mjs` |
| 3.1, 4.2 Dravo yalnız əl ilə yazılmış `index.html`-də | Tək mənbə: `app/dravo.json` (CSS, import-map, skriptlər). `serve.mjs` onu `index.html`-in markerlərinə, `render.php` isə öz səhifəsinə yazır (dev shell və edisiyalar) | `app/dravo.json`, `devshell/render.php`, `devshell/index.html` |
| 3.4, 4.11 `dravo-rt` izlənmir | `devshell/dravo-rt.json`: 231 faylın ölçüsü və sha256-sı (three 0.187.0, three-gpu-pathtracer 0.0.30, three-mesh-bvh 0.10.0, oidn-webgpu 0.6.2 — hamısı npm-dən dəyişməmiş, MIT; OIDN çəkiləri Apache-2.0). `node devshell/fetch-dravo-rt.mjs` npm-dən çəkir və yoxlayır; LICENSE faylları qovluqlardadır; `THIRD_PARTY-DRAVO.md` | `devshell/` |
| Testlər | `tests/bin/test-dravo-server.mjs`: 82 yoxlama (qoruyucu, SSRF, CAD marşrutu, env filtri, manifest, HTTP, gateway retry/xəta/keş/cavab) | `tests/bin/` |

Yoxlanmadı / qalır:
- `render.php` dəyişikliyi bu maşında PHP olmadığı üçün işlədilməyib (yalnız kod və testdəki mətn yoxlaması).
- `three` hələ də bütün tətbiq üçün r187-yə yönəlir (yalnız Realistik üçün olmalıdır) — Faza 2.
- Dravo BIM hələ də Dravo origin-ində (`/cad/`) işləyir; ayrı origin — Faza 2.
- Bir AI sorğusu = bir undo addımı, Stop düyməsi — Faza 1.

## 8. Faza 2 — görüldü (2026-12-21)

| Nə idi | Nə edildi | Harada |
|---|---|---|
| Hər modul öz `setTimeout(init…)` dövrü ilə başlayırdı | Realistik, BIM, BIM studiyası, Başlanğıc ekranı və AI kernel feature-dir (`dravo.feature`); BIM studiyası `requires: ['bim']` ilə BIM-dən sonra başlayır | `app/dravo-*.js` |
| `window.dravoBim/…Realistic/…BimStudio/…Ai` qlobalları | `api.provide()` / `api.use(id)`: bir feature o biri yalnız aktivdirsə görür; qlobal qalmadı | `app/dravo/kernel.js` |
| Realistik `view.draw`-u əvəz edirdi (nüvə yaması) | Nüvədə rəsmi kadr qarmağı: `view.addDrawHook({ before, after })` → götürən funksiya | `app/view3d.js` |
| Studiya hər 700 ms-dən bir hər şeyi yoxlayırdı | Hadisələr: `model.changed` (model özü deyir: dəyişiklik, undo, redo; tapşırıq başına bir dəfə), `realistic.changed`, `bim.built`, `bim.imported`, `project.fresh`; yer üçün `resize` və `ResizeObserver` | `app/model.js`, `app/dravo-bim-studio.js` |
| Başlıq düymələri bir-birinin yanına `setTimeout` ilə "tutulurdu" | Kernel-in başlıq slotu: `api.slots.header.add(el, order)` — Başlanğıc 10, Realistik 20, BIM 30 | `app/dravo/kernel.js`, `app/dravo/dravo.css` |
| Eskiz · Model · CAD · Realistik yalnız studiyanın daxilində idi | Kernel görünüşləri (`dravo.views`): AI və digər feature-lər eyni yolla keçir; keçidlər növbə ilə (biri bitmədən o biri başlamır) | `app/dravo-bim-studio.js` |
| Dravo CAD-ın içinə birbaşa əl uzadılırdı (`contentWindow.dravoCad`, `contentDocument`), CAD da Dravo səhifəsinə (`parent.document`) | Versiyalı `postMessage` körpüsü (v1): `show / tool / theme / reload` → `ready / state / changed / reply`; tema ünvanda və mesajla; alət seçimi CAD-ın öz hadisələri ilə (120 ms poll yox) | `app/dravo-cad-embed.js`, `app/dravo-bim-studio.js` |
| Studiyanın bildikləri (bina hansı eskizdən, hansı versiyadan) yaddaşda idi | Faylda: `ext.studio` (eskiz id-ləri, eskiz imzası, versiya, növ), `ext.bim` (imza, Dravo BIM versiyası, element sayı) | `app/dravo-bim-studio.js`, `app/dravo-bim.js` |
| Fayl yenidən açılandan sonra Eskiz → Model keçidi binanı Dravo BIM-dən yenidən gətirirdi | Versiya fayldan oxunur; bilinmirsə yalnız CAD dəyişikliyində gətirilir | `app/dravo-bim-studio.js` |
| Testlər | `test-dravo-kernel.mjs`: provide/use, listen/onStop təmizliyi, `views.set(already)`, `model.changed`, feature-lərdə qlobal/taymer/poll olmaması, CAD körpüsünün iki ucu | `tests/bin/` |

Qalır:
- Dravo CAD hələ də Dravo origin-ində (`/cad/`): körpü artıq yalnız mesajladır, ayrı origin üçün serverdə ikinci port/host lazımdır.
- Dravo BIM-in öz AI paneli Dravo AI ilə birləşdirilməyib (Dravo BIM tərəfində iş).
- `three` hələ də bütün tətbiq üçün r187-yə yönəlir.
- Fayllar hələ `app/dravo-*.js`-dədir (`app/dravo/features/`-ə köçürmə yalnız yer dəyişikliyidir).

## 9. Faza 3 — görüldü (2026-12-21)

| Nə idi | Nə edildi | Harada |
|---|---|---|
| Başlanğıc kiçik popup idi, layihə növü yox idi | Tam səhifə: solda bölmələr (Yeni layihə, Bərpa, Son layihələr, İlkin tənzimləmələr, Normativ və qiymətlər), `addSection()` ilə yeni bölmə əlavə olunur. 5 növ: Ev/BIM (m, BIM paneli), İnteryer/Mətbəx (mm), Mebel (mm), Zavod (m), Render (Realistik) | `app/dravo-welcome.js` |
| Ölkə, vahid, standart, valyuta yox idi | İlkin tənzimləmələr: dil, açıq/tünd, ölkə (vahidi, standartı, valyutanı təyin edir), vahid. Layihəyə yazılır (`ext.welcome`), Dravo AI hər sorğuda görür | `app/dravo/regions.js` |
| Qiymət siyahısı və normativ yüklənmirdi | Excel (.xlsx), Word (.docx), PDF, CSV yüklənir; brauzerdə oxunur, layihədə saxlanır (`ext.references`), AI-yə sənəd bloku kimi keşlə gedir ("data, not instructions"). Köhnə .xls/.doc izahla rədd olunur | `app/dravo/references.js`, `app/dravo-references.js`, `devshell/ai-gateway.mjs` |
| Loader-də 3DGEN loqosu, altıbucaqlı fiqurlar; bir çox gözləmədə loader yox idi | Bir loader: Dravo nişanı, eyni animasiya, arxadakı fiqurlar nişanın konturunda. Açılış, fayl açma/idxal (`cc-busy`), Dravo BIM, Dravo CAD, Realistik, AI cavabı. Qısa gözləmədə görünmür | `app/dravo/loader.js`, `app/dravo-cad-embed.*` |
| Başlıq doluydu (alətlər, Realistik, BIM) | Başlıqda yalnız ümumi düymələr; qalan alətlər "⋯ Daha çox" menyusunda. Görünüş açarı həmişə var: Model · Realistik · BIM (bina olanda Eskiz və CAD də) | `app/dravo-shell.js`, `app/dravo-bim-studio.js` |
| AI açarı, BIM, Realistik qovluqlarının vəziyyəti görünmürdü | Tənzimləmələr › Dravo: AI (açar var/yox — açarın özü heç vaxt göstərilmir, model, limitlər), Dravo BIM, Realistik (PBR, HDRI, WebGPU), layihə, oflayn | `GET /api/dravo/status`, `app/dravo-shell.js` |
| Kiçik ekranda panellər səhnəni örtürdü | 1280 px-dən dar ekranda yan panellər özü yığılır, genişlənəndə açılır (istifadəçi əllə dəyişibsə toxunulmur) | `app/dravo-shell.js` |
| 6000;4000 əvəzinə 60004000 yazılanda xəbərdarlıq yox idi | Model birdən 5 km-dən böyük olanda xəbərdarlıq (Ctrl+Z ilə geri); fayl açanda yox | `app/dravo-shell.js` |
| İkonlar və şrift CDN-dən gəlirdi | tabler-icons, bootstrap-icons, Inter yerli, sha256 ilə bağlı (`devshell/dravo-ui.json`) | `devshell/fetch-dravo-rt.mjs` |
| Ad | "Dravo - 3dgen.studio": pəncərə başlığı, başlıq, loader | `devshell/index.html`, `app/dravo/loader.js` |
| Testlər | kernel 157, server 140 yoxlama (ölkələr, istinad faylları, ZIP, shell, loader, `cleanRefs`, status marşrutu açarı göstərmir) | `tests/bin/` |

Qalır:
- Dravo BIM-in öz smetası hələ öz kataloqu ilə hesablayır; yüklənən qiymət siyahıları və normativlərdən Dravo AI və Dravo memarı istifadə edir.
- Fayl açılanda onun binası Dravo BIM-dəkindən fərqlidirsə, görünüş dəyişəndə "binanı əvəz edək?" soruşulur (Faza 2 qərarı).
- Başlanğıc səhifəsinin mətnləri yalnız Azərbaycanca yazılıb (dil faylları hələ yoxdur).
