# Dravo — Faza 4 planı: hazır studiyaların qoşulması

Tarix: 2026-12-21 · Branch: `dravo-studio`

Mətbəx, fabrik, interyer və render studiyaları artıq 3DGEN-də qurulub. Faza 4 onları yenidən yazmır: **Dravo BIM
kimi qoşur**, amma görünüşdə hər detal Dravo-dur: Dravo adı, Dravo loqosu, bir CSS (Dravo-nun rəngləri, Inter şrifti,
açıq/tünd tema), Dravo loaderi, Dravo AI ilə idarə.

İlk qoşulan: **3DGEN-Factory** (`D:\3dgen-root-main\3DGEN-Factory`) — mebel fabriki. Qapı, pəncərə, fasad, klassik
elementlər, pilləkən, mebel və Mətbəx 2.0; istehsal siyahısı, çertyoj, qiymət, sifariş, PDF. Digər studiyalar sonra.

## Adlar

| 3DGEN-də | Dravo-da |
|---|---|
| 3DGEN.studio-factory | **Dravo Factory** |
| Kitchen Studio · 3DGEN, "3DGEN Mətbəx" | **Dravo Kitchen** |
| render studio | **Dravo Render Studio** (sonrakı addım) |
| 3DGEN Fabrik (PDF/çertyoj başlığı) | Dravo Factory |

## Necə qoşulur (Dravo BIM ilə eyni yol, öz origin-ində)

1. **Server** (`devshell/serve.mjs`): `.env`-də `DRAVO_FACTORY_DIR` varsa, Dravo fabrikin öz Vite serverini
   (`node_modules/vite`) uşaq proses kimi başladır: yalnız `127.0.0.1:8766`, ilk istəkdə, Dravo dayananda dayanır.
   Ayrı origin olduğu üçün fabrikin `/textures`, `/polyhaven`, `/assets` yolları Dravo-nunkılarla toqquşmur.
   Fabrikin repo-sunda heç bir fayl dəyişmir, `dist/` də yığılmır (canlı mənbədən işləyir).
2. **Dravo qatı** (Dravo-nun Vite konfiqurasiyası, `devshell/factory/vite.dravo.mjs`): fabrikin öz konfiqurasiyasını
   oxuyur, üstünə bir plugin əlavə edir:
   - səhifəyə Dravo CSS-i (`app/dravo-factory-embed.css`) və skripti (`app/dravo-factory-embed.js`) qoşur;
   - başlıq: "Dravo Factory" / "Dravo Kitchen";
   - `/logos/logo-*.png` → Dravo nişanı; Inter şrifti Dravo-nun yerli faylından.
3. **Vahid CSS:** fabrikin bütün rəngləri bir dəst dəyişəndən gəlir (`--bg --panel --ink --line --accent --font`…).
   Dravo CSS onları Dravo tokenləri ilə əvəz edir (tünd = Dravo Model, açıq = Dravo Kağız), vurğu rəngi həmişə
   Dravo-nunkudur (#D97757), ayrıca vurğu düyməsi gizlənir.
4. **Ad və loqo:** skript başlıqdakı brendi, loaderi, pəncərə başlığını Dravo-ya çevirir (Dravo CAD-dakı kimi).
5. **Dravo-da görünüş:** görünüş açarında **Factory** və **Kitchen**; başlanğıc səhifəsində "Mebel" →
   Dravo Factory, "İnteryer/Mətbəx" → Dravo Kitchen. Dravo loaderi gözləmədə; tema və dil Dravo-dan ötürülür.
6. **Körpü (postMessage v1):** `theme`, `lang` (fabrikin öz düymələri ilə), `ready`, `state`.

## Dravo AI ilə idarə — A yolu (seçildi, quruldu)

Fabrik repo-suna yalnız əlavə edildi (commit olunmayıb):
- yeni fayl `src/host/dravoBridge.js`: `useDravoHost(studio, commands)`, `factoryCommands`, `kitchenCommands`,
  istehsal/qiymət xülasəsi və GLB eksportu (yüklənən teksturaları gözləyir, çəkilə bilməyənləri kətana çevirir və ya
  surətdən çıxarır — fabrikin öz obyektləri dəyişmir);
- `App.jsx` və `KitchenStudio.jsx`: bir import və bir `useDravoHost(...)` çağırışı.
Körpü yalnız səhifə Dravo-da işləyəndə (`<html data-dravo>`, Dravo-nun Vite qatı qoyur) qoşulur; `npm run dev`-də heç nə etmir.

Yol: Dravo səhifəsi → `postMessage {cmd:'call', id, name, input}` (studiyanın origin-inə) → `/@dravo/embed.js`
(Dravo səhifəsinin origin-ini yoxlayır) → `window.__dravoStudio.call` → cavab `{type:'result', id, ok, result|error}`.
Dəyişən əmrlər React çəkdikdən sonra yeni vəziyyətlə cavab verir.

Dravo AI alətləri (`app/dravo-factory.js`, `FACTORY_TOOLS`, təlimat `FACTORY_PROMPT`):
`factory_state`, `factory_materials`, `factory_set` (məhsul + menyu yolları), `factory_command` (fabrikin öz köməkçisi),
`factory_production` (hissələr, furnitura, əməliyyatlar, qiymət; istəsə istehsal panelini açır), `kitchen_state`,
`kitchen_set` (yollar, bütöv üslub, bütöv layihə), `kitchen_command`, `kitchen_production`, `studio_to_model`
(GLB → Dravo modeli, redaktə olunan qrup, bir geri-al addımı). Üstəlik `dravo_view` (bütün görünüşlər).

Qalanlar: PDF/çertyoj başlıqlarında "3DGEN" mətni (fabrikin kodunda); fabrik parametrlərinin Dravo faylında saxlanması;
şüşə panelinin Dravo modelində kölgələnməsi; məhsulu BIM binasının açılışına yerləşdirmə.

## Model ↔ studiyalar (eskiz → Kitchen, BIM/eskiz ↔ Factory)

- `app/dravo/shape-read.js`: seçimi (üzlər, xətlər, qruplar; BIM elementi qrupdur) dünya metrləri ilə oxuyur; yuxarıdan
  görünən formanı tanıyır (I, L, U piştaxta və ya otaq düzbucaqlısı; oxlar boyu, 90°-lik dönmələrlə); ondan Dravo Kitchen
  layihəsi qurur (otaq, forma, qol uzunluqları, dərinlik, blokun hündürlüyündən piştaxta hündürlüyü, sığan modullar);
  BIM elementinin adından məhsulu (qapı, pəncərə, pilləkən, şüşə sistem, mebel), ölçüsündən eni, hündürlüyü, divar
  qalınlığını və istiqamətini çıxarır; geri qoymaq üçün matrisləri verir.
- Sağ klik menyusu (kernel: `api.menu.context`): "Dravo Factory-də düzəlt: Qapı" (ad bilinməyəndə seçim pəncərəsi),
  "Dravo Kitchen: mətbəxə çevir" (forma tanınanda).
- Studiyanın üstündəki zolaqda "Yerinə qoy" (eyni yer, ölçü və istiqamət; seçilmiş olan gizlənir, bir geri-al addımı)
  və "Modelə əlavə et" (modelin yanına).
- Körpü: `set_size` (məhsulun öz eni/hündürlüyü, aralığın içində), mətbəx `get_glb {room:false}` (otaqsız).
- Dravo AI: `factory_from_selection`, `kitchen_from_selection`, `studio_to_model {place: same|beside}`.

Hədlər: forma oxlar boyu çəkilməlidir; qapının açılış tərəfi elementdən götürülmür; mətbəxin tavan işıq relsi də gəlir.

## Sıra

1. Server + Dravo qatı + vahid CSS + adlar + görünüş açarı (körpüsüz işləyir) — **indi**
2. Körpü (A) + Dravo AI alətləri — **quruldu**
3. Factory məhsulunu Dravo səhnəsinə / BIM binasına yerləşdirmə (qapı, pəncərə BIM-in açılışlarına)
4. Növbəti: Dravo Render (`D:\3dgen-root-main\3DGEN- renderer`, real-time və AI render) eyni yolla

## Saxlama

Fabrikin parametrləri indi yenidən yükləmədə itir, sifarişlər brauzerin IndexedDB-sindədir. Körpü ilə Dravo layihə
faylına (`ext.factory`) yazılacaq.
